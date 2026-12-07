// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { markdownToPlain, renderMarkdown } from "@/lib/markdown";

describe("sanitised Markdown", () => {
  it("renders the reviewer subset", () => {
    const html = renderMarkdown("## Cells\n\n- **Nucleus**: stores *DNA*\n- `ATP`");
    expect(html).toContain("<h2>Cells</h2>");
    expect(html).toContain("<strong>Nucleus</strong>");
    expect(html).toContain("<em>DNA</em>");
  });

  it("shows raw HTML as text instead of running it", () => {
    const html = renderMarkdown('Hi <script>alert(1)</script> <img src=x onerror="alert(1)"> <b onclick="x()">b</b>');
    expect(html).not.toMatch(/<(script|img|b)[\s>]/);
    expect(html).not.toMatch(/<[^>]+\son\w+=/);
    expect(html).toContain("&lt;script&gt;");
  });

  it("drops images and unsafe links, hardens safe ones", () => {
    const html = renderMarkdown("![pic](https://x.test/a.png) [bad](javascript:alert(1)) [ok](https://example.org)");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('<a href="https://example.org" target="_blank" rel="noopener noreferrer nofollow">ok</a>');
  });

  it("flattens Markdown to plain text", () => {
    expect(markdownToPlain("## Title\n- **Bold** and [link](https://x)")).toBe("Title\n• Bold and link");
  });
});

describe("Basic-mode reviewer rendering", () => {
  it("renders escaped source text as text, never as tags or links", async () => {
    const { buildBasicLesson } = await import("@/noai/basic");
    const evil = buildBasicLesson("x", [{ id: "c1", heading: "<img src=x onerror=alert(1)>", text: "Mitosis is a *process* of <b>division</b> [link](javascript:alert(1)) in cells." }]);
    const html = renderMarkdown(evil.reviewer_markdown);
    expect(html).not.toMatch(/<img|<b>|<a /i);
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("<strong>Mitosis</strong>");
  });
});
