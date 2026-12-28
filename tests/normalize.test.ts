import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createEntry, normalizeDocument } from "../src/normalize.js";
import { SCHEMA_VERSION } from "../src/schema.js";

describe("normalize and dedupe", () => {
  it("assigns stable ids and collapses duplicate content", () => {
    const first = createEntry({
      category: "behavior",
      content: "Always run npm test.",
      learnedAt: "2026-04-02",
      source: { adapter: "codex", path: "AGENTS.md" },
    });
    const second = createEntry({
      category: "behavior",
      content: "  always   run npm test. ",
      learnedAt: "2026-05-01",
      tags: ["cursor:alwaysApply"],
    });
    const result = normalizeDocument({
      schemaVersion: SCHEMA_VERSION,
      entries: [first, second],
    });
    assert.equal(result.document.entries.length, 1);
    assert.equal(result.document.entries[0]?.id, first.id);
    assert.equal(result.document.entries[0]?.learnedAt, "2026-04-02");
    assert.ok(result.document.entries[0]?.tags?.includes("cursor:alwaysApply"));
    assert.equal(result.duplicates.length, 1);
  });

  it("keeps the same fact in different categories", () => {
    const result = normalizeDocument({
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({ category: "behavior", content: "Ship on Friday." }),
        createEntry({ category: "workstream", content: "Ship on Friday." }),
      ],
    });
    assert.equal(result.document.entries.length, 2);
  });
});
