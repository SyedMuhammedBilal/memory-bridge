import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { lintDocument, lintPath } from "../src/lint.js";
import { createEntry } from "../src/normalize.js";
import { SCHEMA_VERSION } from "../src/schema.js";
import { repoRoot } from "./helpers.js";

const NOW = new Date("2026-12-29T00:00:00Z");

describe("lint", () => {
  it("flags exact and near duplicates", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "behavior",
            content: "Always run npm test before opening a pull request.",
          }),
          createEntry({
            category: "behavior",
            content: "Always run npm test before opening a pull request.",
          }),
          createEntry({
            category: "behavior",
            content: "Always run npm tests before opening a pull request.",
          }),
        ],
      },
      { now: NOW },
    );
    assert.ok(findings.some((finding) => finding.code === "duplicate"));
    assert.ok(findings.some((finding) => finding.code === "near-duplicate"));
  });

  it("flags stale relative phrases and aged entries", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "workstream",
            content: "Ship the upcoming launch tomorrow.",
            learnedAt: "2026-03-12",
          }),
          createEntry({
            category: "note",
            content: "Priya Shah owns the billing ledger.",
            learnedAt: "2026-06-01",
          }),
        ],
      },
      { now: NOW, staleDays: 90 },
    );
    assert.ok(findings.some((finding) => finding.code === "stale-relative"));
    assert.ok(findings.some((finding) => finding.code === "stale-age"));
  });

  it("flags contradictions, vague, and undated entries", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "profile",
            content: "The maintainer prefers concise PR summaries.",
          }),
          createEntry({
            category: "profile",
            content: "The maintainer prefers detailed PR summaries.",
          }),
          createEntry({
            category: "behavior",
            content: "Always commit secrets to the repo.",
          }),
          createEntry({
            category: "behavior",
            content: "Never commit secrets to the repo.",
          }),
          createEntry({
            category: "note",
            content: "todo",
          }),
        ],
      },
      { now: NOW },
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.code === "contradiction" &&
          finding.message.includes("preference"),
      ),
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.code === "contradiction" &&
          finding.message.includes("negation"),
      ),
    );
    assert.ok(findings.some((finding) => finding.code === "vague"));
    assert.ok(findings.some((finding) => finding.code === "undated"));
  });

  it("does not flag unrelated preferences as contradictions", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "behavior",
            content: "Prefer TypeScript for backend",
          }),
          createEntry({
            category: "behavior",
            content: "Prefer Tailwind for styling",
          }),
        ],
      },
      { now: NOW },
    );
    assert.equal(
      findings.some((finding) => finding.code === "contradiction"),
      false,
    );
  });

  it("flags prefer-over comparisons and shared-subject preferences", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "behavior",
            content: "Prefer TypeScript over JavaScript",
          }),
          createEntry({
            category: "behavior",
            content: "Prefer JavaScript over TypeScript",
          }),
        ],
      },
      { now: NOW },
    );
    assert.ok(findings.some((finding) => finding.code === "contradiction"));
  });

  it("flags contradictions across categories", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "profile",
            content: "Always use pnpm.",
            source: { adapter: "codex", path: "AGENTS.md", section: "Profile" },
          }),
          createEntry({
            category: "behavior",
            content: "Never use pnpm.",
            source: { adapter: "claude-code", path: "CLAUDE.md", section: "Behavior" },
          }),
        ],
      },
      { now: NOW },
    );
    const contradiction = findings.find(
      (finding) => finding.code === "contradiction",
    );
    assert.ok(contradiction);
    assert.equal(contradiction?.sources?.length, 2);
  });

  it("flags masked negations that share a positive phrase", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "behavior",
            content: "Never use pnpm in legacy scripts; use npm there",
          }),
          createEntry({
            category: "behavior",
            content: "Always use pnpm",
          }),
        ],
      },
      { now: NOW },
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.code === "contradiction" &&
          finding.message.includes("negation"),
      ),
    );
  });

  it("treats the stale-days boundary as inclusive", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "note",
            content: "Priya Shah owns the billing ledger.",
            learnedAt: "2026-09-30",
          }),
        ],
      },
      { now: NOW, staleDays: 90 },
    );
    assert.ok(findings.some((finding) => finding.code === "stale-age"));
  });

  it("reports no contradiction warnings on the Cursor example", async () => {
    const result = await lintPath(path.join(repoRoot, "examples/cursor"), {
      from: "cursor",
      now: NOW,
    });
    assert.equal(
      result.findings.filter((finding) => finding.code === "contradiction")
        .length,
      0,
    );
  });

  it("lints every detected tool format when --from is omitted", async () => {
    const { tempDir, writeTree } = await import("./helpers.js");
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- Always use pnpm for installs.
`,
      "AGENTS.md": `# AGENTS.md

## Behavior
- Never use pnpm for installs.
`,
    });
    const result = await lintPath(dir, { now: NOW });
    assert.ok(result.adapters.includes("claude-code"));
    assert.ok(result.adapters.includes("codex"));
    assert.ok(
      result.findings.some((finding) => finding.code === "contradiction"),
    );
    assert.ok(
      result.findings.some((finding) =>
        finding.sources?.some((source) => source.path === "CLAUDE.md"),
      ),
    );
  });

  it("does not flag identical rules shared across different adapters", async () => {
    const { tempDir, writeTree } = await import("./helpers.js");
    const dir = await tempDir();
    await writeTree(dir, {
      ".cursor/rules/coding.mdc": `---
description: Coding rules
alwaysApply: true
---

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
    });
    const result = await lintPath(dir, { now: NOW });
    assert.ok(result.adapters.includes("cursor"));
    assert.ok(result.adapters.includes("claude-code"));
    assert.equal(
      result.findings.filter((finding) => finding.code === "duplicate").length,
      0,
    );
    assert.equal(
      result.findings.filter((finding) => finding.code === "near-duplicate")
        .length,
      0,
    );
  });

  it("still flags identical rules repeated within the same adapter", async () => {
    const { tempDir, writeTree } = await import("./helpers.js");
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
      ".claude/rules/testing.md": `# Testing

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
      ".cursor/rules/coding.mdc": `---
description: Coding rules
alwaysApply: true
---

## Behavior
- (learned 2026-04-02) Prefer TypeScript for backend services.
`,
    });
    const result = await lintPath(dir, { now: NOW });
    assert.ok(result.adapters.includes("claude-code"));
    assert.ok(result.adapters.includes("cursor"));
    const duplicates = result.findings.filter(
      (finding) => finding.code === "duplicate",
    );
    assert.equal(duplicates.length, 1);
    assert.match(
      duplicates[0]?.message ?? "",
      /Always run npm test before opening a pull request/,
    );
  });
});
