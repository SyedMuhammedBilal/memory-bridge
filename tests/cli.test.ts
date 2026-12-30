import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { repoRoot, runCli, tempDir, writeTree } from "./helpers.js";

describe("CLI subprocess", () => {
  it("lists adapters", async () => {
    const result = await runCli(["list-adapters"]);
    assert.equal(result.code, 0);
    assert.match(result.stdout, /claude-code/);
    assert.match(result.stdout, /grok-bot/);
    assert.match(result.stdout, /cursor/);
    assert.match(result.stdout, /copilot/);
    assert.match(result.stdout, /windsurf/);
    assert.match(result.stdout, /cline/);
    assert.match(result.stdout, /antigravity/);
    assert.match(result.stdout, /openclaw/);
    assert.match(result.stdout, /mem0/);
  });

  it("detects example formats", async () => {
    const result = await runCli(["detect", "examples/cursor", "--json"]);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as {
      matches: Array<{ adapter: string }>;
    };
    assert.ok(parsed.matches.some((match) => match.adapter === "cursor"));
  });

  it("ranks claude-code first for the Claude example tree", async () => {
    const result = await runCli(["detect", "examples/claude-code", "--json"]);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as {
      matches: Array<{ adapter: string }>;
    };
    assert.equal(parsed.matches[0]?.adapter, "claude-code");
    assert.equal(
      parsed.matches.some((match) => match.adapter === "grok-bot"),
      false,
    );
  });

  it("inspects with json summary", async () => {
    const result = await runCli([
      "inspect",
      "examples/codex",
      "--from",
      "codex",
      "--json",
    ]);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as {
      total: number;
      dated: number;
      counts: { world: number };
    };
    assert.ok(parsed.total >= 5);
    assert.ok(parsed.dated >= 3);
    assert.ok(parsed.counts.world >= 1);
  });

  it("dry-runs conversion without writing files", async () => {
    const output = path.join(await tempDir(), "out");
    const result = await runCli([
      "convert",
      "--from",
      "grok-bot",
      "--to",
      "markdown",
      "--input",
      "examples/grok-bot",
      "--output",
      output,
      "--dry-run",
    ]);
    assert.equal(result.code, 0);
    assert.match(result.stdout, /MEMORY.md/);
    assert.match(result.stdout, /learned 2026-03-12/);
    await assert.rejects(() => readFile(path.join(output, "MEMORY.md"), "utf8"));
  });

  it("refuses to overwrite without --force and succeeds with --force", async () => {
    const dir = await tempDir();
    const output = path.join(dir, "AGENTS.md");
    await writeFile(output, "existing\n", "utf8");

    const blocked = await runCli([
      "convert",
      "--from",
      "codex",
      "--to",
      "codex",
      "--input",
      "examples/codex/AGENTS.md",
      "--output",
      output,
    ]);
    assert.equal(blocked.code, 1);
    assert.match(blocked.stderr, /Refusing to overwrite/);
    assert.equal(await readFile(output, "utf8"), "existing\n");

    const forced = await runCli([
      "convert",
      "--from",
      "codex",
      "--to",
      "codex",
      "--input",
      "examples/codex/AGENTS.md",
      "--output",
      output,
      "--force",
    ]);
    assert.equal(forced.code, 0);
    const written = await readFile(output, "utf8");
    assert.match(written, /Priya Shah/);
  });

  it("emits convert json", async () => {
    const result = await runCli([
      "convert",
      "--from",
      "markdown",
      "--to",
      "json",
      "--input",
      "examples/markdown",
      "--json",
      "--dry-run",
    ]);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as {
      document: { schemaVersion: string; entries: unknown[] };
      dryRun: boolean;
    };
    assert.equal(parsed.document.schemaVersion, "1.0");
    assert.equal(parsed.dryRun, true);
    assert.ok(parsed.document.entries.length > 0);
  });

  it("fails on missing paths and unknown adapters", async () => {
    const missing = await runCli(["detect", "does-not-exist"]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /Path not found/);

    const unknown = await runCli([
      "convert",
      "--from",
      "nope",
      "--to",
      "json",
      "--input",
      "examples/markdown",
    ]);
    assert.equal(unknown.code, 1);
    assert.match(unknown.stderr, /Unknown adapter/);
  });

  it("fails on invalid canonical json", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "memory.json": '{"schemaVersion":"1.0","entries":[{"id":"x"}]}',
    });
    const result = await runCli([
      "inspect",
      path.join(dir, "memory.json"),
      "--from",
      "json",
    ]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /category|content|Entry/);
  });

  it("prints help", async () => {
    const result = await runCli(["--help"]);
    assert.equal(result.code, 0);
    assert.match(result.stdout, /membridge/);
    assert.match(result.stdout, /memory-bridge/);
    assert.match(result.stdout, /convert --from/);
    assert.match(result.stdout, /copilot/);
    assert.match(result.stdout, /antigravity/);
    assert.match(result.stdout, /diff --left/);
    assert.match(result.stdout, /sync --source/);
    assert.match(result.stdout, /lint <path>/);
    assert.match(result.stdout, /--strict/);
    assert.match(result.stdout, /--stale-days/);
  });

  it("rejects missing, non-numeric, and negative --stale-days values", async () => {
    const missing = await runCli([
      "lint",
      "examples/grok-bot",
      "--from",
      "grok-bot",
      "--stale-days",
    ]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /--stale-days/);

    const invalid = await runCli([
      "lint",
      "examples/grok-bot",
      "--from",
      "grok-bot",
      "--stale-days",
      "soon",
    ]);
    assert.equal(invalid.code, 1);
    assert.match(invalid.stderr, /--stale-days/);

    const negative = await runCli([
      "lint",
      "examples/grok-bot",
      "--from",
      "grok-bot",
      "--stale-days",
      "-1",
    ]);
    assert.equal(negative.code, 1);
    assert.match(negative.stderr, /--stale-days/);
  });

  it("exits 1 on warnings when --strict is set", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "MEMORY.md": `# Memory

## Behavior

- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
`,
    });
    const relaxed = await runCli(["lint", dir, "--from", "markdown"]);
    assert.equal(relaxed.code, 0);
    const strict = await runCli(["lint", dir, "--from", "markdown", "--strict"]);
    assert.equal(strict.code, 1);
    assert.match(strict.stdout, /duplicate/);
  });

  it("includes source locations in lint findings", async () => {
    const result = await runCli([
      "lint",
      "examples/grok-bot",
      "--from",
      "grok-bot",
      "--json",
    ]);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as {
      findings: Array<{ source?: { path?: string }; sources?: unknown[] }>;
    };
    assert.ok(parsed.findings.some((finding) => finding.source?.path === "memory.md"));
  });

  it("diffs two example trees", async () => {
    const result = await runCli([
      "diff",
      "--left",
      "examples/grok-bot",
      "--right",
      "examples/markdown",
      "--left-from",
      "grok-bot",
      "--right-from",
      "markdown",
      "--json",
    ]);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as {
      shared: unknown[];
      onlyLeft: Array<{ content: string }>;
      left: { adapter: string };
      right: { adapter: string };
    };
    assert.equal(parsed.left.adapter, "grok-bot");
    assert.equal(parsed.right.adapter, "markdown");
    assert.ok(parsed.shared.length >= 3);
    assert.ok(
      parsed.onlyLeft.some((entry) =>
        entry.content.includes("America/Los_Angeles"),
      ),
    );
  });

  it("lints a fixture with duplicates and stale facts", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "MEMORY.md": `# Memory

## Workstream

- (learned 2026-03-12) Ship the upcoming launch tomorrow.
- (learned 2026-03-12) Ship the upcoming launch tomorrow.

## Notes

- todo
`,
    });
    const result = await runCli(["lint", dir, "--from", "markdown", "--json"]);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as {
      findings: Array<{ code: string }>;
      counts: { warn: number };
    };
    assert.ok(parsed.counts.warn >= 1);
    assert.ok(parsed.findings.some((finding) => finding.code === "duplicate"));
    assert.ok(
      parsed.findings.some((finding) => finding.code === "stale-relative"),
    );
  });

  it("syncs with dry-run, refuses overwrite, and writes with --force", async () => {
    const dir = await tempDir();
    const source = path.join(dir, "source");
    const target = path.join(dir, "target");
    await writeTree(source, {
      "MEMORY.md": `# Memory

## Behavior

- Always run npm test before opening a pull request.
- Use named exports.
`,
    });
    await writeTree(target, {
      "MEMORY.md": `# Memory

## Profile

- The team works in America/Los_Angeles.
`,
    });

    const preview = await runCli([
      "sync",
      "--source",
      source,
      "--target",
      target,
      "--from",
      "markdown",
      "--to",
      "markdown",
      "--dry-run",
    ]);
    assert.equal(preview.code, 0);
    assert.match(preview.stdout, /Dry run/);
    assert.match(preview.stdout, /named exports/);
    const before = await readFile(path.join(target, "MEMORY.md"), "utf8");
    assert.equal(before.includes("named exports"), false);

    const blocked = await runCli([
      "sync",
      "--source",
      source,
      "--target",
      target,
      "--from",
      "markdown",
      "--to",
      "markdown",
    ]);
    assert.equal(blocked.code, 1);
    assert.match(blocked.stderr, /Refusing to overwrite/);

    const forced = await runCli([
      "sync",
      "--source",
      source,
      "--target",
      target,
      "--from",
      "markdown",
      "--to",
      "markdown",
      "--force",
    ]);
    assert.equal(forced.code, 0);
    const afterIndex = await readFile(path.join(target, "MEMORY.md"), "utf8");
    const afterBehavior = await readFile(path.join(target, "memory/behavior.md"), "utf8");
    const afterProfile = await readFile(path.join(target, "memory/profile.md"), "utf8");
    assert.match(afterIndex, /memory\/behavior\.md/);
    assert.match(afterBehavior, /named exports/);
    assert.match(afterProfile, /Los_Angeles/);
  });

  it("emits GitHub workflow commands and rejects unknown --format values", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "MEMORY.md": `# Memory

## Behavior

- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
`,
    });
    const github = await runCli([
      "lint",
      dir,
      "--from",
      "markdown",
      "--format",
      "github",
    ]);
    assert.equal(github.code, 0);
    assert.match(github.stdout, /::warning file=MEMORY\.md,title=duplicate::/);

    const invalid = await runCli([
      "lint",
      dir,
      "--from",
      "markdown",
      "--format",
      "xml",
    ]);
    assert.equal(invalid.code, 1);
    assert.match(invalid.stderr, /Unknown --format/);

    const jsonAlias = await runCli([
      "lint",
      dir,
      "--from",
      "markdown",
      "--json",
    ]);
    assert.equal(jsonAlias.code, 0);
    const parsed = JSON.parse(jsonAlias.stdout) as { findings: unknown[] };
    assert.ok(parsed.findings.length > 0);

    const formatJson = await runCli([
      "lint",
      dir,
      "--from",
      "markdown",
      "--format",
      "json",
    ]);
    assert.equal(formatJson.code, 0);
    JSON.parse(formatJson.stdout);
  });

  it("prints version 0.4.0", async () => {
    const result = await runCli(["--version"]);
    assert.equal(result.code, 0);
    assert.equal(result.stdout.trim(), "0.4.0");
  });

  it("reports no findings after syncing aligned Cursor and Claude Code rules", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      ".cursor/rules/coding.mdc": `---
description: Coding rules
alwaysApply: true
modified: 2026-04-02
---

## Behavior
- Always run npm test before opening a pull request.
- Prefer TypeScript for backend services.
`,
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- (learned 2026-03-01) Never run npm test before opening a pull request.
- (learned 2026-03-01) Prefer JavaScript for backend services.
`,
    });

    const sync = await runCli(
      [
        "sync",
        "--source",
        dir,
        "--target",
        dir,
        "--from",
        "cursor",
        "--to",
        "claude-code",
        "--strategy",
        "prefer-source",
        "--force",
      ],
      { cwd: dir },
    );
    assert.equal(sync.code, 0, sync.stderr);

    const lint = await runCli(["lint", dir]);
    assert.equal(lint.code, 0, lint.stderr);
    assert.match(lint.stdout, /Findings: 0/);
    assert.doesNotMatch(lint.stdout, /\[warn\] duplicate/);

    const strict = await runCli(["lint", dir, "--strict"]);
    assert.equal(strict.code, 0, strict.stderr);
    assert.match(strict.stdout, /Findings: 0/);
  });

  it("creates a missing sync target when --to is provided", async () => {
    const dir = await tempDir();
    const target = path.join(dir, "out");
    const result = await runCli([
      "sync",
      "--source",
      "examples/markdown",
      "--target",
      target,
      "--from",
      "markdown",
      "--to",
      "codex",
    ]);
    assert.equal(result.code, 0);
    const written = await readFile(path.join(target, "AGENTS.md"), "utf8");
    assert.match(written, /Priya Shah/);
  });
});
