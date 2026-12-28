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
    assert.match(result.stdout, /memory-bridge/);
    assert.match(result.stdout, /convert --from/);
  });
});
