import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { codexAdapter } from "../../src/adapters/codex.js";
import { context, file } from "../helpers.js";

const agents = `# AGENTS.md

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- Always run npm test before opening a pull request.

## World
### Person: Priya Shah
- (learned 2026-06-01) Priya Shah owns the billing ledger.

## Durable notes
- Demo codeword is violet-kestrel.
`;

describe("codex adapter", () => {
  it("detects AGENTS.md", () => {
    const match = codexAdapter.detect(context([file("AGENTS.md", agents)]));
    assert.ok(match);
    assert.equal(match?.adapter, "codex");
  });

  it("does not claim Antigravity .agents/AGENTS.md", () => {
    const match = codexAdapter.detect(
      context([file(".agents/AGENTS.md", agents)]),
    );
    assert.equal(match, undefined);
  });

  it("parses sections, dates, and entity headers", () => {
    const document = codexAdapter.parse(context([file("AGENTS.md", agents)]));
    const profile = document.entries.find((entry) => entry.category === "profile");
    assert.equal(profile?.learnedAt, "2026-03-12");
    const person = document.entries.find((entry) => entry.entity?.name === "Priya Shah");
    assert.equal(person?.category, "world");
    assert.equal(person?.entity?.kind, "Person");
    assert.equal(person?.learnedAt, "2026-06-01");
    const note = document.entries.find((entry) => entry.category === "note");
    assert.match(note?.content ?? "", /violet-kestrel/);
  });

  it("renders sectioned AGENTS.md", () => {
    const document = codexAdapter.parse(context([file("AGENTS.md", agents)]));
    const rendered = codexAdapter.render(document);
    assert.equal(rendered.files[0]?.relativePath, "AGENTS.md");
    const content = rendered.files[0]?.content ?? "";
    assert.match(content, /## Profile/);
    assert.match(content, /## Behavior/);
    assert.match(content, /### Person: Priya Shah/);
    assert.match(content, /\(learned 2026-06-01\)/);
  });
});
