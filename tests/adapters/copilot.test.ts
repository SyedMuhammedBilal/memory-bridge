import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { copilotAdapter } from "../../src/adapters/copilot.js";
import { convertMemory } from "../../src/convert.js";
import { detectPath } from "../../src/detect.js";
import { lintPath } from "../../src/lint.js";
import { context, file, repoRoot, tempDir, writeTree } from "../helpers.js";

const repoWide = `# Copilot instructions

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- Always run npm test before opening a pull request.
`;

const scoped = `---
description: TypeScript conventions
applyTo: src/**/*.ts, tests/**/*.ts
---

- Use named exports, not default exports.
- Prefer unknown over any.
`;

describe("copilot adapter", () => {
  it("detects repo-wide and path-scoped Copilot instruction files", () => {
    const match = copilotAdapter.detect(
      context([
        file(".github/copilot-instructions.md", repoWide),
        file(".github/instructions/typescript.instructions.md", scoped),
      ]),
    );
    assert.ok(match);
    assert.equal(match?.adapter, "copilot");
    assert.equal(match?.files.length, 2);
    assert.ok((match?.confidence ?? 0) >= 0.95);
  });

  it("does not false-positive on generic Markdown", () => {
    const match = copilotAdapter.detect(
      context([
        file("README.md", "# Notes\n\n- Remember to write tests.\n"),
        file("docs/guide.md", "## Behavior\n\n- Always run npm test.\n"),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("preserves frontmatter, dates, categories, and entities", () => {
    const document = copilotAdapter.parse(
      context([
        file(".github/copilot-instructions.md", repoWide),
        file(".github/instructions/typescript.instructions.md", scoped),
        file(
          ".github/instructions/world.instructions.md",
          `---
description: World facts
applyTo: "**"
---

## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"Person: Priya Shah"} -->
`,
        ),
      ]),
    );
    const profile = document.entries.find((entry) =>
      entry.content.includes("concise PR summaries"),
    );
    assert.equal(profile?.category, "profile");
    assert.equal(profile?.learnedAt, "2026-03-12");
    assert.ok(profile?.tags?.includes("copilot:repo-wide"));

    const ts = document.entries.find((entry) =>
      entry.content.includes("named exports"),
    );
    assert.ok(ts?.tags?.includes("copilot:applyTo:src/**/*.ts"));
    assert.ok(ts?.tags?.includes("copilot:description:TypeScript conventions"));

    const person = document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.equal(person?.source?.path, "memory.md");
  });

  it("renders repo-wide instructions and scoped frontmatter", () => {
    const document = copilotAdapter.parse(
      context([
        file(".github/copilot-instructions.md", repoWide),
        file(".github/instructions/typescript.instructions.md", scoped),
      ]),
    );
    const rendered = copilotAdapter.render(document);
    const paths = rendered.files.map((item) => item.relativePath);
    assert.ok(paths.includes(".github/copilot-instructions.md"));
    const scopedFile = rendered.files.find((item) =>
      item.relativePath.endsWith(".instructions.md"),
    );
    assert.ok(scopedFile);
    assert.match(scopedFile?.content ?? "", /applyTo:/);
    assert.match(scopedFile?.content ?? "", /src\/\*\*\/\*\.ts/);
  });

  it("round-trips provenance through grok-bot, claude-code, cursor, and codex", async () => {
    const input = path.join(repoRoot, "examples/copilot");
    for (const target of ["grok-bot", "claude-code", "cursor", "codex"] as const) {
      const converted = await convertMemory({
        from: "copilot",
        to: target,
        input,
      });
      const dir = await tempDir();
      const files: Record<string, string> = {};
      for (const item of converted.files) files[item.relativePath] = item.content;
      await writeTree(dir, files);
      const back = await convertMemory({
        from: target,
        to: "copilot",
        input: dir,
      });
      const person = back.document.entries.find(
        (entry) => entry.entity?.name === "Priya Shah",
      );
      assert.equal(person?.learnedAt, "2026-06-01");
      assert.equal(person?.source?.adapter, "copilot");
      const rendered = back.files.map((item) => item.content).join("\n");
      assert.match(rendered, /mb-source/);
      assert.match(rendered, /learned 2026-06-01/);
    }
  });

  it("detects the Copilot example without treating README markdown as Copilot", async () => {
    const matches = await detectPath(path.join(repoRoot, "examples/copilot"));
    assert.equal(matches[0]?.adapter, "copilot");
    const generic = await tempDir();
    await writeTree(generic, {
      "README.md": "# Hello\n\n- Just a readme.\n",
    });
    const genericMatches = await detectPath(generic);
    assert.equal(
      genericMatches.some((match) => match.adapter === "copilot"),
      false,
    );
  });

  it("includes Copilot files in multi-tool lint when --from is omitted", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- Always use pnpm for installs.
`,
      ".github/copilot-instructions.md": `# Copilot instructions

## Behavior
- Never use pnpm for installs.
`,
    });
    const result = await lintPath(dir);
    assert.ok(result.adapters.includes("claude-code"));
    assert.ok(result.adapters.includes("copilot"));
    assert.ok(
      result.findings.some((finding) => finding.code === "contradiction"),
    );
  });
});
