import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { markdownAdapter } from "../../src/adapters/markdown.js";
import { context, file } from "../helpers.js";

const memory = `# Memory

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- Always run npm test.

## World
### Person: Priya Shah
- (learned 2026-06-01) Priya Shah owns the billing ledger.
`;

describe("markdown adapter", () => {
  it("detects portable MEMORY.md", () => {
    const match = markdownAdapter.detect(context([file("MEMORY.md", memory)]));
    assert.ok(match);
    assert.equal(match?.adapter, "markdown");
  });

  it("parses headings, dates, and entities", () => {
    const document = markdownAdapter.parse(context([file("MEMORY.md", memory)]));
    assert.equal(
      document.entries.find((entry) => entry.category === "profile")?.learnedAt,
      "2026-03-12",
    );
    const person = document.entries.find((entry) => entry.entity?.name === "Priya Shah");
    assert.equal(person?.category, "world");
    assert.equal(person?.source?.adapter, "markdown");
  });

  it("renders MEMORY.md and category files", () => {
    const document = markdownAdapter.parse(context([file("MEMORY.md", memory)]));
    const rendered = markdownAdapter.render(document);
    const paths = rendered.files.map((item) => item.relativePath);
    assert.ok(paths.includes("MEMORY.md"));
    assert.ok(paths.includes("memory/profile.md"));
    assert.match(rendered.files[0]?.content ?? "", /## Profile/);
    assert.match(rendered.files[0]?.content ?? "", /\(learned 2026-03-12\)/);
  });
});
