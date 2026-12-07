import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { chunkBlocks, splitIntoParts } from "@/ingest/chunk";
import { detectKind } from "@/ingest/extract";
import { htmlToBlocks } from "@/ingest/parsers/html";
import { pagesToBlocks, type PdfItem } from "@/ingest/parsers/pdfLayout";
import { textToBlocks } from "@/ingest/parsers/plainText";
import { extractPptx } from "@/ingest/parsers/pptx";
import { slideOrder, slideXmlToBlocks } from "@/ingest/parsers/pptxXml";
import { countWords, decodeEntities, dehyphenate, isPageNumber, normalizeText, reflowLines, stripRepeatedLines } from "@/ingest/text";
import type { Block } from "@/ingest/types";

const words = (n: number, w = "word") => Array.from({ length: n }, (_, i) => `${w}${i}`).join(" ") + ".";

describe("text cleaning", () => {
  it("normalises quotes, ligatures, soft hyphens and spaces", () => {
    expect(normalizeText("  “Smart”  quotes­ and ﬁle  \n  next ")).toBe('"Smart" quotes and file\nnext');
  });
  it("re-joins hyphenated line breaks only between lowercase letters", () => {
    expect(dehyphenate("photo-\nsynthesis and COVID-\n19")).toBe("photosynthesis and COVID-\n19");
  });
  it("recognises page-number shapes", () => {
    for (const s of ["3", "- 12 -", "Page 4", "page 4 of 20", "4 / 20", "p. 7"]) expect(isPageNumber(s), s).toBe(true);
    for (const s of ["Chapter 3", "3 types of cells", "Page layout basics"]) expect(isPageNumber(s), s).toBe(false);
  });
  it("drops running headers/footers that repeat across pages, keeps real text", () => {
    const topics = ["mitosis", "meiosis", "osmosis", "diffusion"];
    const pages = [1, 2, 3, 4].map((n) => ["BIO 101 · Prof. Cruz", `Unique content about ${topics[n - 1]}.`, `Page ${n} of 4`]);
    const out = stripRepeatedLines(pages, 0.5);
    expect(out.every((p) => p.length === 1 && p[0]!.startsWith("Unique"))).toBe(true);
  });
  it("re-flows soft line breaks but keeps list items on their own lines", () => {
    expect(reflowLines("molecule into two\nmolecules of pyruvate.\n• First item\n• Second\n1. Step one\ncontinues")).toBe(
      "molecule into two molecules of pyruvate.\n• First item\n• Second\n1. Step one continues",
    );
  });
  it("decodes entities", () => {
    expect(decodeEntities("A &amp; B &lt;3 &#8212; &#x2019; &nbsp;x")).toBe("A & B <3 — ’  x");
  });
});

describe("heading-based chunking", () => {
  it("starts a chunk at each heading and carries the heading path", () => {
    const blocks: Block[] = [
      { kind: "heading", text: "Cells", level: 1 },
      { kind: "heading", text: "Organelles", level: 2 },
      { kind: "text", text: words(120) },
      { kind: "heading", text: "Membranes", level: 2 },
      { kind: "text", text: words(120) },
    ];
    const chunks = chunkBlocks(blocks);
    expect(chunks.map((c) => c.heading)).toEqual(["Cells › Organelles", "Cells › Membranes"]);
  });

  it("splits long sections near the target size and never exceeds the max", () => {
    const blocks: Block[] = [{ kind: "heading", text: "Long", level: 1 }, ...Array.from({ length: 12 }, () => ({ kind: "text" as const, text: words(200) }))];
    const chunks = chunkBlocks(blocks, { targetWords: 450, maxWords: 900, minWords: 60, maxChars: 20000 });
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.words <= 900)).toBe(true);
  });

  it("splits a single giant paragraph by sentences", () => {
    const giant = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} has exactly eight words here.`).join(" ");
    const chunks = chunkBlocks([{ kind: "text", text: giant }], { targetWords: 100, maxWords: 150, minWords: 20, maxChars: 20000 });
    expect(chunks.every((c) => c.words <= 150)).toBe(true);
    expect(chunks.map((c) => c.text).join(" ")).toContain("Sentence number 59");
  });

  it("merges tiny sections into a neighbour", () => {
    const blocks: Block[] = [
      { kind: "heading", text: "Intro", level: 1 },
      { kind: "text", text: "Short intro line." },
      { kind: "heading", text: "Body", level: 1 },
      { kind: "text", text: words(200) },
    ];
    const chunks = chunkBlocks(blocks);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.text).toContain("Short intro line.");
  });

  it("splits files over the per-source caps into parts", () => {
    const chunks = Array.from({ length: 10 }, (_, i) => ({ heading: `H${i}`, text: words(400), words: 400, pages: [i * 6 + 1, i * 6 + 6] }));
    const parts = splitIntoParts(chunks, 60, { maxWords: 1500, maxPages: 50 });
    expect(parts.length).toBe(4);
    expect(parts.every((p) => p.words <= 1500)).toBe(true);
    expect(splitIntoParts(chunks.slice(0, 2), 12)).toHaveLength(1);
  });
});

describe("PDF layout analysis", () => {
  const line = (str: string, y: number, size = 10, bold = false): PdfItem => ({ str, x: 50, y, size, bold });
  it("finds headings by font size, joins paragraphs, strips repeated footers", () => {
    const page = (n: number): PdfItem[] => [
      line("BIO 101 Lecture Notes", 790, 8),
      ...(n === 1
        ? [
            line("Chapter 2: Cells", 750, 20),
            line("The cell is the basic unit of life. All living", 700),
            line("things are made of cells.", 688),
            line("Organelles", 650, 13),
            line("The nucleus stores DNA.", 630),
          ]
        : [line(n === 2 ? "Ribosomes build proteins from amino acids." : "Lysosomes digest waste inside the cell.", 700)]),
      line(String(n), 30, 8),
    ];
    const blocks = pagesToBlocks([page(1), page(2), page(3)]);
    const first = blocks.filter((b) => b.page === 1);
    expect(first).toEqual([
      { kind: "heading", text: "Chapter 2: Cells", level: 1, page: 1 },
      { kind: "text", text: "The cell is the basic unit of life. All living\nthings are made of cells.", page: 1 },
      { kind: "heading", text: "Organelles", level: 2, page: 1 },
      { kind: "text", text: "The nucleus stores DNA.", page: 1 },
    ]);
  });
});

describe("DOCX (mammoth HTML)", () => {
  it("keeps heading levels, list items, and bold-only short paragraphs as headings", () => {
    const html = "<h1>Unit 1</h1><p>Intro &amp; overview.</p><p><strong>Key Ideas</strong></p><ul><li>First</li><li>Second</li></ul><h2>Part A</h2><p>Body<br />text</p>";
    expect(htmlToBlocks(html)).toEqual([
      { kind: "heading", text: "Unit 1", level: 1 },
      { kind: "text", text: "Intro & overview." },
      { kind: "heading", text: "Key Ideas", level: 3 },
      { kind: "text", text: "• First" },
      { kind: "text", text: "• Second" },
      { kind: "heading", text: "Part A", level: 2 },
      { kind: "text", text: "Body\ntext" },
    ]);
  });
});

const slideXml = (title: string | null, bullets: string[]) => `<?xml version="1.0"?>
<p:sld xmlns:a="a" xmlns:p="p" xmlns:r="r"><p:cSld><p:spTree>
${title ? `<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp>` : ""}
<p:sp><p:nvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:txBody>${bullets
  .map((b) => `<a:p><a:r><a:t>${b}</a:t></a:r></a:p>`)
  .join("")}</p:txBody></p:sp>
</p:spTree></p:cSld></p:sld>`;

describe("PPTX", () => {
  it("reads slide titles, bullets (with entities and line breaks) and notes", () => {
    const xml = slideXml("Mitosis", ["Prophase &amp; metaphase", "Ana<a:br/>phase"]).replace("Ana<a:br/>phase", "Ana</a:t></a:r><a:br/><a:r><a:t>phase");
    const notes = `<p:notes xmlns:a="a" xmlns:p="p"><p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Remember PMAT.</a:t></a:r></a:p></p:txBody></p:sp></p:notes>`;
    expect(slideXmlToBlocks(xml, 4, notes)).toEqual([
      { kind: "heading", text: "Mitosis", level: 2, page: 4 },
      { kind: "text", text: "Prophase & metaphase", page: 4 },
      { kind: "text", text: "Ana phase", page: 4 },
      { kind: "text", text: "Notes: Remember PMAT.", page: 4 },
    ]);
    expect(slideXmlToBlocks(slideXml(null, ["Only body"]), 2)[0]).toEqual({ kind: "heading", text: "Slide 2", level: 2, page: 2 });
  });

  it("follows presentation order, not file names", () => {
    const pres = `<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>`;
    const rels = `<Relationships><Relationship Id="rId2" Type="slide" Target="slides/slide1.xml"/><Relationship Id="rId3" Type="slide" Target="slides/slide2.xml"/><Relationship Id="rId1" Type="master" Target="slideMasters/slideMaster1.xml"/></Relationships>`;
    expect(slideOrder(pres, rels)).toEqual(["ppt/slides/slide2.xml", "ppt/slides/slide1.xml"]);
  });

  it("extracts a real .pptx zip end to end", async () => {
    const zip = new JSZip();
    zip.file("ppt/presentation.xml", `<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst></p:presentation>`);
    zip.file("ppt/_rels/presentation.xml.rels", `<Relationships><Relationship Id="rId2" Target="slides/slide1.xml"/><Relationship Id="rId3" Target="slides/slide2.xml"/></Relationships>`);
    zip.file("ppt/slides/slide1.xml", slideXml("Genetics", ["DNA carries genetic information."]));
    zip.file("ppt/slides/slide2.xml", slideXml("Alleles", ["An allele is a variant form of a gene."]));
    const data = await zip.generateAsync({ type: "arraybuffer" });
    const r = await extractPptx(data);
    expect(r.pageCount).toBe(2);
    expect(r.blocks.map((b) => b.text)).toEqual(["Genetics", "DNA carries genetic information.", "Alleles", "An allele is a variant form of a gene."]);
  });

  it("maps a broken file to the export-as-PDF error", async () => {
    await expect(extractPptx(new TextEncoder().encode("not a zip").buffer as ArrayBuffer)).rejects.toMatchObject({ code: "pptx_failed" });
  });
});

describe("plain text and detection", () => {
  it("parses markdown headings, ALL-CAPS headings and paragraphs", () => {
    expect(textToBlocks("# Title\n\nPara one\ncontinues.\n\nKEY TERMS\n- item")).toEqual([
      { kind: "heading", text: "Title", level: 1 },
      { kind: "text", text: "Para one\ncontinues." },
      { kind: "heading", text: "KEY TERMS", level: 2 },
      { kind: "text", text: "- item" },
    ]);
  });
  it("detects kinds by MIME type and extension", () => {
    expect(detectKind("a.PDF", "")).toBe("pdf");
    expect(detectKind("x", "application/vnd.openxmlformats-officedocument.presentationml.presentation")).toBe("pptx");
    expect(detectKind("photo.HEIC", "")).toBe("image");
    expect(detectKind("notes.key", "")).toBeNull();
  });
  it("counts words", () => expect(countWords("  one two\nthree ")).toBe(3));
});
