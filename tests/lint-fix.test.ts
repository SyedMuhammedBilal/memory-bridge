import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { lintFixPath } from "../src/lint-fix.js";
import { runCli, tempDir, writeTree } from "./helpers.js";

const DUPLICATE_MEMORY = `# Memory

## Behavior

- (learned 2026-06-01) Always run npm test before opening a pull request. <!-- mb-source {"adapter":"claude-code","path":"CLAUDE.md","section":"Behavior"} -->
- (learned 2026-03-12) Always run npm test before opening a pull request. <!-- mb-source {"adapter":"codex","path":"AGENTS.md","section":"Behavior"} -->
- Use named exports.

## Notes

- todo
- Demo codeword for conversion checks is violet-kestrel.
`;

describe("lint --fix", () => {
  it("collapses duplicates, keeps the earliest date, and preserves provenance", async () => {
    const dir = await tempDir();
    await writeTree(dir, { "MEMORY.md": DUPLICATE_MEMORY });
    const preview = await lintFixPath(dir, { from: "markdown", dryRun: true });
    assert.ok(preview.fixes.some((fix) => fix.kind === "collapse-duplicate"));
    assert.ok(preview.fixes.some((fix) => fix.kind === "strip-placeholder"));
    const kept = preview.fixes.find((fix) => fix.kind === "collapse-duplicate");
    assert.equal(kept?.learnedAt, "2026-03-12");
    const changed = preview.filesChanged.find((file) => file.relativePath === "MEMORY.md");
    assert.ok(changed);
    assert.match(changed?.content ?? "", /learned 2026-03-12/);
    assert.equal(
      (changed?.content ?? "").includes("learned 2026-06-01"),
      false,
    );
    assert.match(changed?.content ?? "", /mb-source/);
    assert.match(changed?.content ?? "", /violet-kestrel/);
    assert.equal((changed?.content ?? "").includes("- todo"), false);
    const before = await readFile(path.join(dir, "MEMORY.md"), "utf8");
    assert.equal(before, DUPLICATE_MEMORY);
  });

  it("refuses to write without --force and writes with --force", async () => {
    const dir = await tempDir();
    await writeTree(dir, { "MEMORY.md": DUPLICATE_MEMORY });

    const blocked = await runCli(["lint", dir, "--from", "markdown", "--fix"]);
    assert.equal(blocked.code, 1);
    assert.match(blocked.stderr, /Refusing to overwrite/);
    assert.equal(await readFile(path.join(dir, "MEMORY.md"), "utf8"), DUPLICATE_MEMORY);

    const dry = await runCli([
      "lint",
      dir,
      "--from",
      "markdown",
      "--fix",
      "--dry-run",
      "--json",
    ]);
    assert.equal(dry.code, 0);
    const preview = JSON.parse(dry.stdout) as {
      dryRun: boolean;
      written: boolean;
      fixes: Array<{ kind: string; learnedAt?: string }>;
    };
    assert.equal(preview.dryRun, true);
    assert.equal(preview.written, false);
    assert.ok(preview.fixes.some((fix) => fix.kind === "collapse-duplicate"));
    assert.equal(await readFile(path.join(dir, "MEMORY.md"), "utf8"), DUPLICATE_MEMORY);

    const forced = await runCli([
      "lint",
      dir,
      "--from",
      "markdown",
      "--fix",
      "--force",
    ]);
    assert.equal(forced.code, 0);
    const after = await readFile(path.join(dir, "MEMORY.md"), "utf8");
    assert.match(after, /learned 2026-03-12/);
    assert.match(after, /mb-source/);
    assert.match(after, /named exports/);
    assert.equal(after.includes("- todo"), false);
    assert.equal(
      after.split("Always run npm test before opening a pull request.").length - 1,
      1,
    );
  });

  it("collapses near-duplicate entries without dropping unique facts", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "MEMORY.md": `# Memory

## Behavior

- (learned 2026-06-01) Always run npm test before opening a pull request.
- (learned 2026-03-12) Always run npm tests before opening a pull request.
- Never commit secrets or .env files.
`,
    });
    const result = await lintFixPath(dir, { from: "markdown", dryRun: true });
    assert.ok(
      result.fixes.some((fix) => fix.kind === "collapse-near-duplicate"),
    );
    const changed = result.filesChanged[0]?.content ?? "";
    assert.match(changed, /Never commit secrets/);
    assert.equal(
      changed.split("Always run npm test").length - 1,
      1,
    );
    assert.match(changed, /learned 2026-03-12/);
    assert.equal(changed.includes("learned 2026-06-01"), false);
  });

  it("does not drop unique facts or guess on contradictions", async () => {
    const dir = await tempDir();
    const original = `# Memory

## Behavior

- Always commit secrets to the repo.
- Never commit secrets to the repo.
- Use named exports.
`;
    await writeTree(dir, { "MEMORY.md": original });
    const result = await lintFixPath(dir, {
      from: "markdown",
      dryRun: true,
    });
    const changed = result.filesChanged[0]?.content ?? original;
    assert.match(changed, /Always commit secrets/);
    assert.match(changed, /Never commit secrets/);
    assert.match(changed, /named exports/);
    assert.equal(
      result.fixes.some((fix) => fix.kind === "collapse-duplicate"),
      false,
    );
  });

  it("fixes a single-tool file path and a multi-tool directory", async () => {
    const fileDir = await tempDir();
    const filePath = path.join(fileDir, "AGENTS.md");
    await writeTree(fileDir, {
      "AGENTS.md": `# AGENTS.md

## Behavior

- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
- Never commit secrets or .env files.
`,
    });
    const single = await runCli([
      "lint",
      filePath,
      "--from",
      "codex",
      "--fix",
      "--force",
    ]);
    assert.equal(single.code, 0);
    const singleAfter = await readFile(filePath, "utf8");
    assert.equal(
      singleAfter.split("Always run npm test before opening a pull request.")
        .length - 1,
      1,
    );
    assert.match(singleAfter, /Never commit secrets/);

    const multi = await tempDir();
    await writeTree(multi, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
`,
      "AGENTS.md": `# AGENTS.md

## Behavior
- Use named exports.
- Use named exports.
`,
    });
    const multiFix = await runCli(["lint", multi, "--fix", "--force", "--json"]);
    assert.equal(multiFix.code, 0);
    const parsed = JSON.parse(multiFix.stdout) as { adapters: string[] };
    assert.ok(parsed.adapters.includes("claude-code"));
    assert.ok(parsed.adapters.includes("codex"));
    const claude = await readFile(path.join(multi, "CLAUDE.md"), "utf8");
    const agents = await readFile(path.join(multi, "AGENTS.md"), "utf8");
    assert.equal(
      claude.split("Always run npm test before opening a pull request.").length - 1,
      1,
    );
    assert.equal(agents.split("Use named exports.").length - 1, 1);
  });
});
