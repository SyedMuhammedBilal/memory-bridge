import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { antigravityAdapter } from "../../src/adapters/antigravity.js";
import { convertMemory } from "../../src/convert.js";
import { detectPath } from "../../src/detect.js";
import { diffPaths } from "../../src/diff.js";
import { lintFixPath } from "../../src/lint-fix.js";
import { lintPath } from "../../src/lint.js";
import { syncMemory } from "../../src/sync.js";
import {
  context,
  file,
  repoRoot,
  runCli,
  tempDir,
  writeTree,
} from "../helpers.js";

const alwaysOn = `---
trigger: always_on
description: Always-on Harborlight rules
---

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- Always run npm test before opening a pull request.
`;

const modelDecision = `---
trigger: model_decision
description: Apply when reviewing Harborlight billing ownership.
---

## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"Person: Priya Shah"} -->
`;

const globRule = `---
trigger: glob
globs: "*.ts, *.tsx"
description: TypeScript conventions
---

- Prefer unknown over any.
`;

const manualRule = `---
trigger: manual
description: Release checklist
---

- Confirm the changelog is updated before tagging a release.
`;

const gemini = `# GEMINI.md

## Behavior
- (learned 2026-04-02) Never commit secrets or \`.env\` files.
`;

describe("antigravity adapter", () => {
  it("detects canonical, legacy, and standalone Antigravity files", () => {
    const match = antigravityAdapter.detect(
      context([
        file(".agents/rules/always.md", alwaysOn),
        file(".agent/rules/legacy.md", alwaysOn),
        file("GEMINI.md", gemini),
        file(".agents/GEMINI.md", gemini),
        file(".agents/AGENTS.md", gemini),
      ]),
    );
    assert.ok(match);
    assert.equal(match?.adapter, "antigravity");
    assert.equal(match?.files.length, 5);
    assert.ok((match?.confidence ?? 0) >= 0.95);
  });

  it("does not detect a repo that only has root AGENTS.md", () => {
    const match = antigravityAdapter.detect(
      context([
        file(
          "AGENTS.md",
          "# AGENTS.md\n\n## Behavior\n- Always run npm test.\n",
        ),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("does not scan nested .agents/rules subdirectories", () => {
    const match = antigravityAdapter.detect(
      context([
        file(
          ".agents/rules/frontend/react.md",
          "---\ntrigger: always_on\n---\n\n- Use function components.\n",
        ),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("does not false-positive on generic Markdown or Codex skills", () => {
    const match = antigravityAdapter.detect(
      context([
        file("README.md", "# Notes\n\n- Remember to write tests.\n"),
        file(".agents/skills/memory-bridge/SKILL.md", "# memory-bridge\n"),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("reads all four triggers, strips frontmatter, and preserves dates and provenance", () => {
    const document = antigravityAdapter.parse(
      context([
        file(".agents/rules/always.md", alwaysOn),
        file(".agents/rules/world.md", modelDecision),
        file(".agents/rules/typescript.md", globRule),
        file(".agents/rules/release.md", manualRule),
        file(
          ".agents/rules/legacy-glob.md",
          `---
trigger: glob
glob: src/**/*.ts
description: Legacy glob key
---

- Keep TypeScript strict mode enabled.
`,
        ),
      ]),
    );

    const profile = document.entries.find((entry) =>
      entry.content.includes("concise PR summaries"),
    );
    assert.equal(profile?.category, "profile");
    assert.equal(profile?.learnedAt, "2026-03-12");
    assert.ok(profile?.tags?.includes("antigravity:trigger:always_on"));
    assert.equal(
      document.entries.some((entry) => /trigger:/.test(entry.content)),
      false,
    );

    const person = document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.equal(person?.source?.path, "memory.md");
    assert.ok(person?.tags?.includes("antigravity:trigger:model_decision"));

    const ts = document.entries.find((entry) =>
      entry.content.includes("unknown over any"),
    );
    assert.ok(ts?.tags?.includes("antigravity:trigger:glob"));
    assert.ok(ts?.tags?.includes("antigravity:glob:*.ts"));
    assert.ok(ts?.tags?.includes("antigravity:glob:*.tsx"));

    const manual = document.entries.find((entry) =>
      entry.content.includes("changelog is updated"),
    );
    assert.ok(manual?.tags?.includes("antigravity:trigger:manual"));

    const legacyGlob = document.entries.find((entry) =>
      entry.content.includes("strict mode"),
    );
    assert.ok(legacyGlob?.tags?.includes("antigravity:glob:src/**/*.ts"));
  });

  it("reads GEMINI.md, .agents/GEMINI.md, .agents/AGENTS.md, and legacy .agent/rules", () => {
    const document = antigravityAdapter.parse(
      context([
        file("GEMINI.md", gemini),
        file(".agents/GEMINI.md", gemini),
        file(".agents/AGENTS.md", gemini),
        file(".agent/rules/legacy.md", alwaysOn),
      ]),
    );
    assert.ok(
      document.entries.some((entry) =>
        entry.tags?.includes("antigravity:standalone"),
      ),
    );
    assert.ok(
      document.entries.some((entry) => entry.tags?.includes("antigravity:legacy")),
    );
    assert.ok(
      document.entries.some((entry) => entry.learnedAt === "2026-04-02"),
    );
  });

  it("normalizes camelCase triggers on read and writes snake_case frontmatter", () => {
    const document = antigravityAdapter.parse(
      context([
        file(
          ".agents/rules/camel.md",
          `---
trigger: alwaysOn
description: Camel case trigger
---

- Always run npm test before opening a pull request.
`,
        ),
      ]),
    );
    assert.ok(
      document.entries[0]?.tags?.includes("antigravity:trigger:always_on"),
    );
    const rendered = antigravityAdapter.render(document);
    const rule = rendered.files.find((item) =>
      item.relativePath.startsWith(".agents/rules/"),
    );
    assert.ok(rule);
    assert.match(rule?.content ?? "", /^---\ntrigger: always_on/m);
    assert.doesNotMatch(rule?.content ?? "", /alwaysOn/);
  });

  it("writes valid .agents/rules markdown and quotes globs that start with *", () => {
    const document = antigravityAdapter.parse(
      context([
        file(".agents/rules/always.md", alwaysOn),
        file(".agents/rules/typescript.md", globRule),
        file(".agents/rules/world.md", modelDecision),
        file(".agents/rules/release.md", manualRule),
      ]),
    );
    const rendered = antigravityAdapter.render(document);
    assert.ok(
      rendered.files.every((item) =>
        item.relativePath.startsWith(".agents/rules/"),
      ),
    );
    assert.equal(
      rendered.files.some((item) => item.relativePath === "AGENTS.md"),
      false,
    );
    assert.equal(
      rendered.files.some((item) => item.relativePath.startsWith(".agent/")),
      false,
    );

    for (const item of rendered.files) {
      assert.match(item.content, /^---\ntrigger: (always_on|model_decision|glob|manual)\n/);
    }

    const globFile = rendered.files.find((item) => item.content.includes("*.ts"));
    assert.ok(globFile);
    assert.match(globFile?.content ?? "", /trigger: glob/);
    assert.match(globFile?.content ?? "", /globs: "\*\.ts, \*\.tsx"/);

    const modelFile = rendered.files.find((item) =>
      item.content.includes("Priya Shah"),
    );
    assert.match(modelFile?.content ?? "", /trigger: model_decision/);
    assert.match(modelFile?.content ?? "", /description:/);

    const manualFile = rendered.files.find((item) =>
      item.content.includes("changelog"),
    );
    assert.match(manualFile?.content ?? "", /trigger: manual/);
  });

  it("round-trips a render without generated-artifact leaks", () => {
    const original = antigravityAdapter.parse(
      context([
        file("GEMINI.md", gemini),
        file(".agents/rules/typescript.md", globRule),
      ]),
    );
    const rendered = antigravityAdapter.render(original);
    const parsed = antigravityAdapter.parse(
      context(rendered.files.map((item) => file(item.relativePath, item.content))),
    );
    assert.equal(
      parsed.entries.some((entry) =>
        /converted by memory-bridge/i.test(entry.content),
      ),
      false,
    );
    assert.ok(
      parsed.entries.some((entry) => entry.content.includes("unknown over any")),
    );
    assert.ok(
      parsed.entries.some((entry) => entry.learnedAt === "2026-04-02"),
    );
  });

  it("detects the Antigravity example and ignores a Codex-only AGENTS.md tree", async () => {
    const matches = await detectPath(path.join(repoRoot, "examples/antigravity"));
    assert.equal(matches[0]?.adapter, "antigravity");
    const codexOnly = await detectPath(path.join(repoRoot, "examples/codex"));
    assert.equal(
      codexOnly.some((match) => match.adapter === "antigravity"),
      false,
    );
    assert.equal(codexOnly[0]?.adapter, "codex");
  });

  it("lets claude-code, codex, and antigravity coexist in one repo", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
      "AGENTS.md": `# AGENTS.md

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
      ".agents/AGENTS.md": `# Antigravity workspace rules

## Behavior
- (learned 2026-04-02) Keep pull requests small and covered by tests.
`,
      ".agents/rules/always.md": alwaysOn,
    });
    const matches = await detectPath(dir);
    const names = matches.map((match) => match.adapter);
    assert.ok(names.includes("claude-code"));
    assert.ok(names.includes("codex"));
    assert.ok(names.includes("antigravity"));

    const linted = await lintPath(dir);
    assert.ok(linted.adapters.includes("claude-code"));
    assert.ok(linted.adapters.includes("codex"));
    assert.ok(linted.adapters.includes("antigravity"));
    assert.equal(
      linted.findings.filter((finding) => finding.code === "duplicate").length,
      0,
    );
  });

  it("round-trips Claude Code, Codex, and Antigravity with dates and provenance", async () => {
    const harborlight = {
      "CLAUDE.md": `# CLAUDE.md

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"Person: Priya Shah"} -->
`,
      "AGENTS.md": `# AGENTS.md

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"Person: Priya Shah"} -->
`,
      "GEMINI.md": gemini,
      ".agents/rules/world.md": modelDecision,
    };

    const hops: Array<{ from: string; to: string }> = [
      { from: "claude-code", to: "antigravity" },
      { from: "codex", to: "antigravity" },
      { from: "antigravity", to: "claude-code" },
      { from: "antigravity", to: "codex" },
      { from: "claude-code", to: "codex" },
      { from: "codex", to: "claude-code" },
    ];

    for (const hop of hops) {
      const source = await tempDir();
      await writeTree(source, harborlight);
      const converted = await convertMemory({
        from: hop.from,
        to: hop.to,
        input: source,
      });
      const dir = await tempDir();
      const files: Record<string, string> = {};
      for (const item of converted.files) files[item.relativePath] = item.content;
      await writeTree(dir, files);
      const back = await convertMemory({
        from: hop.to,
        to: hop.from,
        input: dir,
      });
      const person = back.document.entries.find(
        (entry) => entry.entity?.name === "Priya Shah",
      );
      assert.equal(person?.learnedAt, "2026-06-01");
      assert.equal(person?.source?.adapter, "grok-bot");
      assert.equal(person?.source?.path, "memory.md");
      const rendered = back.files.map((item) => item.content).join("\n");
      assert.match(rendered, /Priya Shah/);
      assert.match(rendered, /learned 2026-06-01|2026-06-01/);
      assert.match(rendered, /mb-source/);
    }
  });

  it("diffs, syncs, and lints Claude Code, Codex, and Antigravity together", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
      "AGENTS.md": `# AGENTS.md

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
`,
    });

    const converted = await convertMemory({
      from: "claude-code",
      to: "antigravity",
      input: dir,
    });
    const files: Record<string, string> = {};
    for (const item of converted.files) files[item.relativePath] = item.content;
    await writeTree(dir, files);

    const diff = await diffPaths({
      left: dir,
      right: dir,
      leftFrom: "claude-code",
      rightFrom: "antigravity",
    });
    assert.equal(diff.onlyLeft.length, 0);
    assert.equal(diff.onlyRight.length, 0);
    assert.ok(diff.shared.length >= 2);

    const synced = await syncMemory({
      source: dir,
      target: dir,
      from: "codex",
      to: "antigravity",
      strategy: "merge",
    });
    const syncFiles: Record<string, string> = {};
    for (const item of synced.files) syncFiles[item.relativePath] = item.content;
    await writeTree(dir, syncFiles);

    const linted = await lintPath(dir, { from: "antigravity" });
    assert.equal(
      linted.findings.filter((finding) => finding.severity === "warn").length,
      0,
    );

    const preview = await lintFixPath(dir, {
      from: "antigravity",
      dryRun: true,
    });
    assert.equal(preview.dryRun, true);
  });

  it("runs the built CLI end to end across Claude Code, Codex, and Antigravity", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Profile
- (learned 2026-03-12) The maintainer is a staff engineer who prefers concise PR summaries.

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
- (learned 2026-04-02) Use named exports. Do not add default exports.

## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger and reviews invoice PRs.
`,
      "AGENTS.md": `# AGENTS.md

## Profile
- (learned 2026-03-12) The maintainer is a staff engineer who prefers concise PR summaries.

## Behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.
- (learned 2026-04-02) Use named exports. Do not add default exports.

## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger and reviews invoice PRs.
`,
    });

    const listed = await runCli(["list-adapters"]);
    assert.equal(listed.code, 0);
    assert.match(listed.stdout, /antigravity/);

    const help = await runCli(["--help"]);
    assert.equal(help.code, 0);
    assert.match(help.stdout, /antigravity/);

    const convert = await runCli(
      [
        "convert",
        "--from",
        "claude-code",
        "--to",
        "antigravity",
        "--input",
        dir,
        "--output",
        dir,
        "--force",
      ],
      { cwd: dir },
    );
    assert.equal(convert.code, 0, convert.stderr);

    const detect = await runCli(["detect", dir, "--json"]);
    assert.equal(detect.code, 0, detect.stderr);
    const detected = JSON.parse(detect.stdout) as {
      matches: Array<{ adapter: string }>;
    };
    assert.ok(detected.matches.some((match) => match.adapter === "antigravity"));
    assert.ok(detected.matches.some((match) => match.adapter === "claude-code"));
    assert.ok(detected.matches.some((match) => match.adapter === "codex"));

    const inspect = await runCli(["inspect", dir, "--from", "antigravity"]);
    assert.equal(inspect.code, 0, inspect.stderr);
    assert.match(inspect.stdout, /Adapter: antigravity/);

    const ruleFiles = await convertedRulePaths(dir);
    assert.ok(ruleFiles.length > 0);
    const ruleContents = await Promise.all(
      ruleFiles.map((rulePath) => readFile(rulePath, "utf8")),
    );
    const combinedRules = ruleContents.join("\n");
    assert.match(combinedRules, /trigger: always_on/);
    assert.match(combinedRules, /Priya Shah/);
    assert.match(combinedRules, /learned 2026-06-01/);
    for (const content of ruleContents) {
      assert.match(
        content,
        /^---\ntrigger: (always_on|model_decision|glob|manual)\n/,
      );
    }

    const diff = await runCli([
      "diff",
      "--left",
      dir,
      "--right",
      dir,
      "--left-from",
      "codex",
      "--right-from",
      "antigravity",
    ]);
    assert.equal(diff.code, 0, diff.stderr);
    assert.match(diff.stdout, /Only in left: 0/);
    assert.match(diff.stdout, /Only in right: 0/);

    const syncClaude = await runCli([
      "sync",
      "--source",
      dir,
      "--target",
      dir,
      "--from",
      "antigravity",
      "--to",
      "claude-code",
      "--strategy",
      "merge",
      "--force",
    ]);
    assert.equal(syncClaude.code, 0, syncClaude.stderr);

    const syncCodex = await runCli([
      "sync",
      "--source",
      dir,
      "--target",
      dir,
      "--from",
      "antigravity",
      "--to",
      "codex",
      "--strategy",
      "merge",
      "--force",
    ]);
    assert.equal(syncCodex.code, 0, syncCodex.stderr);

    const lint = await runCli(["lint", dir, "--strict"]);
    assert.equal(lint.code, 0, `${lint.stdout}\n${lint.stderr}`);
    assert.match(lint.stdout, /Findings: 0/);

    const lintFix = await runCli([
      "lint",
      dir,
      "--from",
      "antigravity",
      "--fix",
      "--dry-run",
    ]);
    assert.equal(lintFix.code, 0, lintFix.stderr);
  });
});

async function convertedRulePaths(dir: string): Promise<string[]> {
  const { readdir } = await import("node:fs/promises");
  const rulesDir = path.join(dir, ".agents", "rules");
  const names = await readdir(rulesDir);
  return names
    .filter((name) => name.endsWith(".md"))
    .map((name) => path.join(rulesDir, name));
}
