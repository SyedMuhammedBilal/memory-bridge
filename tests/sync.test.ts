import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createEntry } from "../src/normalize.js";
import { SCHEMA_VERSION } from "../src/schema.js";
import { mergeDocuments } from "../src/sync.js";

const source = {
  schemaVersion: SCHEMA_VERSION,
  entries: [
    createEntry({
      category: "behavior",
      content: "Always run npm test before opening a pull request.",
      learnedAt: "2026-04-02",
    }),
    createEntry({
      category: "world",
      content: "Harborlight invoices are generated nightly at 02:00 UTC.",
      entity: { kind: "Project", name: "Harborlight" },
    }),
  ],
};

const target = {
  schemaVersion: SCHEMA_VERSION,
  entries: [
    createEntry({
      category: "behavior",
      content: "Always run npm test before opening a pull request.",
      learnedAt: "2026-05-01",
    }),
    createEntry({
      category: "world",
      content: "Harborlight invoices are generated nightly at 03:00 UTC.",
      entity: { kind: "Project", name: "Harborlight" },
    }),
    createEntry({
      category: "profile",
      content: "The team works in America/Los_Angeles.",
    }),
  ],
};

describe("sync merge strategies", () => {
  it("merge keeps unique entries from both sides and deduplicates", () => {
    const result = mergeDocuments(source, target, "merge");
    const contents = result.document.entries.map((entry) => entry.content);
    assert.ok(contents.some((content) => content.includes("02:00")));
    assert.ok(contents.some((content) => content.includes("03:00")));
    assert.ok(contents.some((content) => content.includes("Los_Angeles")));
    assert.equal(
      contents.filter((content) => content.includes("npm test")).length,
      1,
    );
    const testEntry = result.document.entries.find((entry) =>
      entry.content.includes("npm test"),
    );
    assert.equal(testEntry?.learnedAt, "2026-04-02");
  });

  it("prefer-source drops conflicting target facts", () => {
    const result = mergeDocuments(source, target, "prefer-source");
    const contents = result.document.entries.map((entry) => entry.content);
    assert.ok(contents.some((content) => content.includes("02:00")));
    assert.equal(
      contents.some((content) => content.includes("03:00")),
      false,
    );
    assert.ok(contents.some((content) => content.includes("Los_Angeles")));
    assert.ok(result.conflictsResolved >= 1);
  });

  it("prefer-target drops conflicting source facts", () => {
    const result = mergeDocuments(source, target, "prefer-target");
    const contents = result.document.entries.map((entry) => entry.content);
    assert.ok(contents.some((content) => content.includes("03:00")));
    assert.equal(
      contents.some((content) => content.includes("02:00")),
      false,
    );
    assert.ok(result.conflictsResolved >= 1);
  });
});
