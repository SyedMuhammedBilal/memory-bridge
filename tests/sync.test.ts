import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { convertMemory } from "../src/convert.js";
import { createEntry } from "../src/normalize.js";
import { SCHEMA_VERSION } from "../src/schema.js";
import { mergeDocuments, syncMemory } from "../src/sync.js";
import { repoRoot, tempDir, writeTree } from "./helpers.js";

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

  it("preserves original provenance when syncing into another format", async () => {
    const converted = await convertMemory({
      from: "grok-bot",
      to: "codex",
      input: path.join(repoRoot, "examples/grok-bot"),
    });
    const dir = await tempDir();
    const source = path.join(dir, "source");
    const target = path.join(dir, "target");
    const files: Record<string, string> = {};
    for (const file of converted.files) files[file.relativePath] = file.content;
    await writeTree(source, files);

    const result = await syncMemory({
      source,
      target,
      from: "codex",
      to: "claude-code",
    });
    const person = result.document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.equal(person?.source?.path, "memory.md");
    const topic = result.files.find((file) =>
      file.content.includes("Priya Shah owns the billing ledger"),
    );
    assert.match(topic?.content ?? "", /mb-source/);
    assert.match(topic?.content ?? "", /"adapter":"grok-bot"/);
  });
});
