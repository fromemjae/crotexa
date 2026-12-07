import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/data/local/db";
import { setCurrentUserId } from "@/data/session";
import type { Lesson, Reviewer } from "@/data/types";
import { buildBasicContent } from "@/features/generation/basicMode";
import { quoteIsInChunk } from "@/llm/citations";
import { blankOut, buildBasicLesson, escapeMd, findDefinitions, parseDefinition, sentences } from "@/noai/basic";

const CELL = {
  id: "c1",
  heading: "Cell structure",
  text: [
    "The cell is the basic unit of life. All living things are made of one or more cells.",
    "The nucleus is the organelle that stores the cell's DNA and controls its activities.",
    "Osmosis refers to the movement of water across a membrane. It is passive.",
    "Ribosomes are the structures that assemble proteins from amino acids.",
    "Organelles\nChlorophyll — the green pigment that absorbs light energy in plants.",
  ].join("\n\n"),
};
const FIL = { id: "c2", heading: "Potosintesis", text: "Ang potosintesis ay ang proseso ng paggawa ng pagkain ng halaman. Mahalaga ito sa buhay." };

describe("no-AI mode: definition finder (plan §7)", () => {
  it("recognises 'is / are / refers to / — / Ang … ay' definitions", () => {
    expect(parseDefinition("The cell is the basic unit of life.")).toMatchObject({ term: "cell", article: "the", verb: "is", definition: "The basic unit of life." });
    expect(parseDefinition("Osmosis refers to the movement of water across a membrane.")).toMatchObject({ term: "Osmosis", definition: "Refers to the movement of water across a membrane." });
    expect(parseDefinition("Chlorophyll — the green pigment that absorbs light energy in plants.")).toMatchObject({ term: "Chlorophyll", verb: "—" });
    expect(parseDefinition("Ang potosintesis ay ang proseso ng paggawa ng pagkain ng halaman.")).toMatchObject({ term: "potosintesis", verb: "ay" });
  });

  it("ignores pronoun subjects, long subjects and sentences that aren't definitions", () => {
    expect(parseDefinition("It is the most important organelle in the cell.")).toBeNull();
    expect(parseDefinition("This is a very long sentence about things.")).toBeNull();
    expect(parseDefinition("The quick brown fox from the big old farm house is a mammal of note.")).toBeNull(); // > 6-word term
    expect(parseDefinition("Glucose is broken down slowly.")).toBeNull(); // "is" + no article: not a definition
    expect(parseDefinition("Short one.")).toBeNull();
  });

  it("splits sentences without breaking on abbreviations", () => {
    expect(sentences("Dr. Cruz is a teacher. Cells divide, e.g. by mitosis. Done!")).toEqual(["Dr. Cruz is a teacher.", "Cells divide, e.g. by mitosis.", "Done!"]);
  });

  it("finds each term once, with its heading (inline sub-headings included)", () => {
    const defs = findDefinitions([CELL, FIL]);
    expect(defs.map((d) => d.term)).toEqual(["cell", "nucleus", "Osmosis", "Ribosomes", "Chlorophyll", "potosintesis"]);
    expect(defs.find((d) => d.term === "Chlorophyll")!.heading).toBe("Organelles");
  });
});

describe("no-AI mode: lesson builder", () => {
  const lesson = buildBasicLesson("The cell", [CELL, FIL]);

  it("makes one card per term, in the source's language, quoting the source", () => {
    expect(lesson.flashcards.map((c) => c.front)).toEqual([
      "What is the cell?", "What is the nucleus?", "What is Osmosis?", "What are Ribosomes?", "What is Chlorophyll?", "Ano ang potosintesis?",
    ]);
    for (const c of lesson.flashcards) expect(quoteIsInChunk(c.source_quote, c.chunk_id === "c1" ? CELL.text : FIL.text)).toBe(true);
  });

  it("blanks out the term; MCQ distractors are other terms, unique, with the answer included", () => {
    for (const q of lesson.questions) {
      expect(q.prompt).toContain("_____");
      expect(q.prompt.toLowerCase()).not.toContain(` ${q.answer.toLowerCase()} `);
      if (q.type === "mcq") {
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options.map((o) => o.toLowerCase())).size).toBe(4);
        expect(q.options).toContain(q.answer);
      }
    }
    expect(lesson.questions.filter((q) => q.type === "identification")).toHaveLength(2); // every 3rd is typed
    expect(lesson.subtopics).toEqual(["Cell structure", "Organelles", "Potosintesis"]);
  });

  it("writes a reviewer by heading with bold terms, marked as Basic", () => {
    expect(lesson.reviewer_markdown).toContain("## Cell structure");
    expect(lesson.reviewer_markdown).toContain("- The **cell** is the basic unit of life.");
    expect(lesson.reviewer_markdown).toContain("Basic reviewer, made on your phone without AI.");
    expect(lesson.key_terms[0]).toEqual({ term: "cell", definition: "The basic unit of life." });
  });

  it("escapes Markdown and HTML in source text (no injected formatting or tags)", () => {
    const evil = buildBasicLesson("x", [{ id: "c1", heading: "<img src=x onerror=alert(1)>", text: "Mitosis is a *process* of <b>division</b> [link](javascript:alert(1)) in cells." }]);
    expect(evil.reviewer_markdown).toContain("\\<img src=x onerror=alert(1)\\>");
    expect(escapeMd("a*b_c")).toBe("a\\*b\\_c");
    for (const escaped of ["\\*process\\*", "\\<b\\>division\\</b\\>", "\\[link\\](javascript:alert(1))"]) expect(evil.reviewer_markdown).toContain(escaped);
  });

  it("still produces a reviewer when nothing looks like a definition", () => {
    const r = buildBasicLesson("Notes", [{ id: "c1", heading: null, text: "We met at noon. Then we left for lunch at the canteen near the gym." }]);
    expect(r.flashcards).toHaveLength(0);
    expect(r.reviewer_markdown).toContain("## Notes");
    expect(blankOut("abc", "z")).toBeNull();
  });
});

describe("no-AI mode: saving a Basic lesson", () => {
  const now = "2026-12-08T00:00:00.000Z";
  beforeEach(async () => {
    setCurrentUserId("u");
    for (const t of db.tables) await t.clear();
    const lesson: Lesson = { id: "L", user_id: "u", subject_id: "S", title: "The cell", status: "basic", error_message: null, generation_mode: null, created_at: now, updated_at: now };
    await db.lessons.put(lesson);
    await db.sources.put({ id: "src", user_id: "u", lesson_id: "L", source_type: "pdf", file_hash: null, storage_path: null, page_count: 1, word_count: 80, created_at: now, updated_at: now });
    await db.source_chunks.put({ id: "chunk-1", user_id: "u", source_id: "src", chunk_index: 0, heading: CELL.heading, text: CELL.text, created_at: now, updated_at: now });
  });

  it("stores reviewer, cards and questions linked to the real chunk (for View in source)", async () => {
    expect(await buildBasicContent("L")).toBe(true);
    expect(await db.reviewers.count()).toBe(1);
    const cards = await db.flashcards.toArray();
    const qs = await db.questions.toArray();
    expect(cards).toHaveLength(5);
    expect(qs.length).toBeGreaterThan(0);
    expect([...cards, ...qs].every((x) => x.source_chunk_id === "chunk-1" && !x.edited)).toBe(true);
    expect(await db.lessons.get("L")).toMatchObject({ status: "basic", generation_mode: "no_ai" });
    expect((await db.outbox.toArray()).some((e) => e.table === "flashcards")).toBe(true); // syncs like any edit
  });

  it("never overwrites an existing (AI or edited) reviewer", async () => {
    await db.reviewers.put({ id: "r", user_id: "u", lesson_id: "L", summary_markdown: "AI", key_terms_json: [], edited: true, created_at: now, updated_at: now } satisfies Reviewer);
    expect(await buildBasicContent("L")).toBe(false);
    expect(await db.flashcards.count()).toBe(0);
  });
});
