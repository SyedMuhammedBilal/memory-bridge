import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { convertMemory } from "../src/convert.js";
import { inspectPath } from "../src/inspect.js";
import { repoRoot } from "./helpers.js";

describe("cross-adapter conversion", () => {
  it("preserves dates, categories, and entities from grok-bot to codex", async () => {
    const result = await convertMemory({
      from: "grok-bot",
      to: "codex",
      input: path.join(repoRoot, "examples/grok-bot"),
    });
    const profile = result.document.entries.find(
      (entry) => entry.category === "profile",
    );
    assert.equal(profile?.learnedAt, "2026-03-12");
    const person = result.document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(person?.source?.adapter, "grok-bot");
    const agents = result.files.find((file) => file.relativePath === "AGENTS.md");
    assert.match(agents?.content ?? "", /\(learned 2026-06-01\)/);
    assert.match(agents?.content ?? "", /### Person: Priya Shah/);
  });

  it("converts claude-code examples to canonical json", async () => {
    const result = await convertMemory({
      from: "claude-code",
      to: "json",
      input: path.join(repoRoot, "examples/claude-code"),
    });
    assert.ok(result.document.entries.length >= 4);
    assert.ok(result.document.entries.some((entry) => entry.learnedAt === "2026-03-12"));
    const json = result.files[0];
    assert.equal(json?.relativePath, "memory.json");
    const parsed = JSON.parse(json?.content ?? "");
    assert.equal(parsed.schemaVersion, "1.0");
  });

  it("round-trips cursor frontmatter through json", async () => {
    const toJson = await convertMemory({
      from: "cursor",
      to: "json",
      input: path.join(repoRoot, "examples/cursor"),
    });
    const tagged = toJson.document.entries.find((entry) =>
      entry.tags?.some((tag) => tag.startsWith("cursor:glob:")),
    );
    assert.ok(tagged);
    const rendered = await convertMemory({
      from: "cursor",
      to: "cursor",
      input: path.join(repoRoot, "examples/cursor"),
    });
    const scoped = rendered.files.find((file) => file.content.includes("src/**/*.ts"));
    assert.ok(scoped);
    assert.match(scoped?.content ?? "", /globs:/);
  });

  it("deduplicates repeated claude-code facts", async () => {
    const inspected = await inspectPath(
      path.join(repoRoot, "examples/claude-code"),
      "claude-code",
    );
    assert.ok(inspected.duplicates >= 1);
    const keys = inspected.document.entries.map(
      (entry) =>
        `${entry.category}|${entry.entity?.name ?? ""}|${entry.content.toLowerCase()}`,
    );
    assert.equal(new Set(keys).size, keys.length);
  });

  it("converts markdown to grok-bot while keeping learned dates", async () => {
    const result = await convertMemory({
      from: "markdown",
      to: "grok-bot",
      input: path.join(repoRoot, "examples/markdown"),
    });
    const memory = result.files[0]?.content ?? "";
    assert.match(memory, /## user_profile/);
    assert.match(memory, /\(learned 2026-03-12\)/);
    assert.match(memory, /### Person: Priya Shah/);
  });

  it("preserves original provenance across a second conversion hop", async () => {
    const first = await convertMemory({
      from: "grok-bot",
      to: "codex",
      input: path.join(repoRoot, "examples/grok-bot"),
    });
    const { tempDir, writeTree } = await import("./helpers.js");
    const dir = await tempDir();
    const files: Record<string, string> = {};
    for (const file of first.files) files[file.relativePath] = file.content;
    await writeTree(dir, files);
    const second = await convertMemory({
      from: "codex",
      to: "json",
      input: dir,
    });
    const person = second.document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.equal(person?.source?.path, "memory.md");
  });

  it("round-trips cursor categories, entities, and dates without .cursorrules duplication", async () => {
    const converted = await convertMemory({
      from: "grok-bot",
      to: "cursor",
      input: path.join(repoRoot, "examples/grok-bot"),
    });
    assert.equal(
      converted.files.some((file) => file.relativePath === ".cursorrules"),
      false,
    );
    const { tempDir, writeTree } = await import("./helpers.js");
    const dir = await tempDir();
    const files: Record<string, string> = {};
    for (const file of converted.files) files[file.relativePath] = file.content;
    await writeTree(dir, files);
    const roundTrip = await convertMemory({
      from: "cursor",
      to: "json",
      input: dir,
    });
    const behavior = roundTrip.document.entries.find((entry) =>
      entry.content.includes("npm test"),
    );
    assert.equal(behavior?.category, "behavior");
    const person = roundTrip.document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.equal(
      roundTrip.document.entries.filter((entry) =>
        entry.content.includes("npm test"),
      ).length,
      1,
    );
  });
});
