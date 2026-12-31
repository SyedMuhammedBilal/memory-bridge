import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { convertMemory } from "../src/convert.js";
import { createEntry } from "../src/normalize.js";
import { SCHEMA_VERSION } from "../src/schema.js";
import {
  findSyncConflicts,
  formatSyncConflicts,
  mergeDocuments,
  syncMemory,
} from "../src/sync.js";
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

describe("sync fail-on-conflict detection", () => {
  it("detects an edited same-topic rule and keeps both file locations", () => {
    const sourceDoc = {
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({
          category: "world",
          content: "Harborlight invoices are generated nightly at 02:00 UTC.",
          entity: { kind: "Project", name: "Harborlight" },
          source: {
            adapter: "claude-code",
            path: "CLAUDE.md",
            section: "World",
          },
        }),
      ],
    };
    const targetDoc = {
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({
          category: "world",
          content: "Harborlight invoices are generated nightly at 03:00 UTC.",
          entity: { kind: "Project", name: "Harborlight" },
          source: {
            adapter: "codex",
            path: "AGENTS.md",
            section: "World",
          },
        }),
      ],
    };

    const conflicts = findSyncConflicts(sourceDoc, targetDoc, {
      sourcePath: "claude-src",
      targetPath: "codex-target",
    });
    assert.equal(conflicts.length, 1);
    assert.match(conflicts[0]?.reason ?? "", /similar rule|edited/i);
    assert.equal(conflicts[0]?.source.path, path.join("claude-src", "CLAUDE.md"));
    assert.equal(conflicts[0]?.source.section, "World");
    assert.equal(conflicts[0]?.target.path, path.join("codex-target", "AGENTS.md"));
    assert.equal(conflicts[0]?.target.section, "World");
    assert.match(conflicts[0]?.source.content ?? "", /02:00/);
    assert.match(conflicts[0]?.target.content ?? "", /03:00/);
  });

  it("detects contradicting rules across CLAUDE.md and AGENTS.md", () => {
    const sourceDoc = {
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({
          category: "behavior",
          content: "Always run npm test before opening a pull request.",
          source: {
            adapter: "claude-code",
            path: "CLAUDE.md",
            section: "Behavior",
          },
        }),
      ],
    };
    const targetDoc = {
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({
          category: "behavior",
          content: "Never run npm test before opening a pull request.",
          source: {
            adapter: "codex",
            path: "AGENTS.md",
            section: "Behavior",
          },
        }),
      ],
    };

    const conflicts = findSyncConflicts(sourceDoc, targetDoc, {
      sourcePath: "/repo/claude",
      targetPath: "/repo/codex",
    });
    assert.equal(conflicts.length, 1);
    assert.match(conflicts[0]?.reason ?? "", /negation|preference|similar/i);
    assert.match(conflicts[0]?.source.content ?? "", /Always run npm test/);
    assert.match(conflicts[0]?.target.content ?? "", /Never run npm test/);
  });

  it("does not treat identical rules as conflicts", () => {
    const document = {
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({
          category: "behavior",
          content: "Always run npm test before opening a pull request.",
        }),
      ],
    };
    const conflicts = findSyncConflicts(document, document, {
      sourcePath: "source",
      targetPath: "target",
    });
    assert.equal(conflicts.length, 0);
  });

  it("returns conflicts from syncMemory only when failOnConflict is set", async () => {
    const dir = await tempDir();
    const sourceDir = path.join(dir, "source");
    const targetDir = path.join(dir, "target");
    await writeTree(sourceDir, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- Always run npm test before opening a pull request.
`,
    });
    await writeTree(targetDir, {
      "AGENTS.md": `# AGENTS.md

## Behavior
- Never run npm test before opening a pull request.
`,
    });

    const withoutFlag = await syncMemory({
      source: sourceDir,
      target: targetDir,
      from: "claude-code",
      to: "codex",
    });
    assert.equal(withoutFlag.conflicts, undefined);

    const withFlag = await syncMemory({
      source: sourceDir,
      target: targetDir,
      from: "claude-code",
      to: "codex",
      failOnConflict: true,
    });
    assert.ok((withFlag.conflicts?.length ?? 0) >= 1);
    const conflict = withFlag.conflicts?.[0];
    assert.match(conflict?.source.path ?? "", /CLAUDE\.md$/);
    assert.match(conflict?.target.path ?? "", /AGENTS\.md$/);
    assert.match(conflict?.source.content ?? "", /Always run npm test/);
    assert.match(conflict?.target.content ?? "", /Never run npm test/);

    const formatted = formatSyncConflicts(withFlag);
    assert.match(formatted, /CLAUDE\.md/);
    assert.match(formatted, /AGENTS\.md/);
    assert.match(formatted, /Always run npm test/);
    assert.match(formatted, /Never run npm test/);
    assert.match(formatted, /--fail-on-conflict/);
  });

  it("returns an empty conflicts array when failOnConflict finds none", async () => {
    const dir = await tempDir();
    const sourceDir = path.join(dir, "source");
    const targetDir = path.join(dir, "target");
    await writeTree(sourceDir, {
      "MEMORY.md": `# Memory

## Behavior
- Use named exports.
`,
    });
    await writeTree(targetDir, {
      "MEMORY.md": `# Memory

## Profile
- The team works in America/Los_Angeles.
`,
    });

    const result = await syncMemory({
      source: sourceDir,
      target: targetDir,
      from: "markdown",
      to: "markdown",
      failOnConflict: true,
    });
    assert.deepEqual(result.conflicts, []);
    assert.ok(result.document.entries.length >= 2);
  });
});
