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

  it("does not treat generic README.md files under memory/ as markdown memory", () => {
    const match = markdownAdapter.detect(
      context([
        file("README.md", "# Project\n\n- Just a readme.\n"),
        file(
          "packages/next/src/lib/memory/README.md",
          "# Debug Memory Usage\n\n- Print heap snapshots.\n",
        ),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("detects a directly targeted README.md without treating directory scans as markdown memory", () => {
    const readme = file("README.md", "# Project\n\n- Just a readme.\n");
    const scanned = markdownAdapter.detect(context([readme]));
    assert.equal(scanned, undefined);
    const targeted = markdownAdapter.detect({
      inputPath: readme.absolutePath,
      rootPath: "/virtual",
      files: [readme],
    });
    assert.ok(targeted);
    assert.deepEqual(targeted?.files, ["README.md"]);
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
    assert.match(rendered.files[0]?.content ?? "", /memory\/profile\.md/);
    const profile = rendered.files.find((item) => item.relativePath === "memory/profile.md");
    assert.match(profile?.content ?? "", /\(learned 2026-03-12\)/);
  });

  it("does not double-count MEMORY.md index entries when category files exist", () => {
    const document = markdownAdapter.parse(context([file("MEMORY.md", memory)]));
    const rendered = markdownAdapter.render(document);
    const roundTrip = markdownAdapter.parse(
      context(rendered.files.map((item) => file(item.relativePath, item.content))),
    );
    assert.equal(roundTrip.entries.length, document.entries.length);
  });
});
