import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { windsurfAdapter } from "../../src/adapters/windsurf.js";
import { convertMemory } from "../../src/convert.js";
import { detectPath } from "../../src/detect.js";
import { lintFixPath } from "../../src/lint-fix.js";
import { lintPath } from "../../src/lint.js";
import { context, file, repoRoot, tempDir, writeTree } from "../helpers.js";

const rootRules = `# Windsurf rules

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- Always run npm test before opening a pull request.
`;

const scoped = `---
trigger: glob
description: TypeScript conventions
globs: src/**/*.ts, tests/**/*.ts
---

- Prefer unknown over any.
`;

describe("windsurf adapter", () => {
  it("detects .windsurfrules and .windsurf/rules markdown", () => {
    const match = windsurfAdapter.detect(
      context([
        file(".windsurfrules", rootRules),
        file(".windsurf/rules/typescript.md", scoped),
      ]),
    );
    assert.ok(match);
    assert.equal(match?.adapter, "windsurf");
    assert.equal(match?.files.length, 2);
    assert.ok((match?.confidence ?? 0) >= 0.95);
  });

  it("does not false-positive on generic Markdown", () => {
    const match = windsurfAdapter.detect(
      context([
        file("README.md", "# Notes\n\n- Remember to write tests.\n"),
        file("docs/guide.md", "## Behavior\n\n- Always run npm test.\n"),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("preserves frontmatter, dates, categories, entities, and provenance", () => {
    const document = windsurfAdapter.parse(
      context([
        file(".windsurfrules", rootRules),
        file(".windsurf/rules/typescript.md", scoped),
        file(
          ".windsurf/rules/world.md",
          `---
trigger: model_decision
description: World facts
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
    assert.ok(profile?.tags?.includes("windsurf:legacy"));

    const ts = document.entries.find((entry) =>
      entry.content.includes("unknown over any"),
    );
    assert.ok(ts?.tags?.includes("windsurf:glob:src/**/*.ts"));
    assert.ok(ts?.tags?.includes("windsurf:trigger:glob"));
    assert.ok(ts?.tags?.includes("windsurf:description:TypeScript conventions"));

    const person = document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.equal(person?.source?.path, "memory.md");
  });

  it("renders .windsurfrules and scoped frontmatter", () => {
    const document = windsurfAdapter.parse(
      context([
        file(".windsurfrules", rootRules),
        file(".windsurf/rules/typescript.md", scoped),
      ]),
    );
    const rendered = windsurfAdapter.render(document);
    const paths = rendered.files.map((item) => item.relativePath);
    assert.ok(paths.includes(".windsurfrules"));
    const scopedFile = rendered.files.find((item) =>
      item.relativePath.startsWith(".windsurf/rules/"),
    );
    assert.ok(scopedFile);
    assert.match(scopedFile?.content ?? "", /trigger: glob/);
    assert.match(scopedFile?.content ?? "", /src\/\*\*\/\*\.ts/);
  });

  it("round-trips provenance through grok-bot, claude-code, cursor, and json", async () => {
    const input = path.join(repoRoot, "examples/windsurf");
    for (const target of ["grok-bot", "claude-code", "cursor", "json"] as const) {
      const converted = await convertMemory({
        from: "windsurf",
        to: target,
        input,
      });
      const dir = await tempDir();
      const files: Record<string, string> = {};
      for (const item of converted.files) files[item.relativePath] = item.content;
      await writeTree(dir, files);
      const back = await convertMemory({
        from: target,
        to: "windsurf",
        input: dir,
      });
      const person = back.document.entries.find(
        (entry) => entry.entity?.name === "Priya Shah",
      );
      assert.equal(person?.learnedAt, "2026-06-01");
      assert.equal(person?.source?.adapter, "windsurf");
      const rendered = back.files.map((item) => item.content).join("\n");
      assert.match(rendered, /mb-source|memoryBridgeSource|Priya Shah/);
      assert.match(rendered, /learned 2026-06-01|2026-06-01/);
    }
  });

  it("round-trips a windsurf render without generated-artifact leaks", () => {
    const original = windsurfAdapter.parse(
      context([
        file(".windsurfrules", rootRules),
        file(".windsurf/rules/typescript.md", scoped),
      ]),
    );
    const rendered = windsurfAdapter.render(original);
    const parsed = windsurfAdapter.parse(
      context(rendered.files.map((item) => file(item.relativePath, item.content))),
    );
    assert.equal(
      parsed.entries.some((entry) =>
        /converted by memory-bridge/i.test(entry.content),
      ),
      false,
    );
    assert.ok(
      parsed.entries.some((entry) =>
        entry.content.includes("concise PR summaries"),
      ),
    );
  });

  it("detects the Windsurf example without treating README markdown as Windsurf", async () => {
    const matches = await detectPath(path.join(repoRoot, "examples/windsurf"));
    assert.equal(matches[0]?.adapter, "windsurf");
    const generic = await tempDir();
    await writeTree(generic, {
      "README.md": "# Hello\n\n- Just a readme.\n",
    });
    const genericMatches = await detectPath(generic);
    assert.equal(
      genericMatches.some((match) => match.adapter === "windsurf"),
      false,
    );
  });

  it("includes Windsurf files in multi-tool lint and supports lint --fix", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- Always use pnpm for installs.
`,
      ".windsurfrules": `# Windsurf rules

## Behavior
- Never use pnpm for installs.
- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
`,
    });
    const result = await lintPath(dir);
    assert.ok(result.adapters.includes("claude-code"));
    assert.ok(result.adapters.includes("windsurf"));
    assert.ok(
      result.findings.some((finding) => finding.code === "contradiction"),
    );

    const preview = await lintFixPath(dir, { from: "windsurf", dryRun: true });
    assert.ok(preview.fixes.some((fix) => fix.kind === "collapse-duplicate"));
  });
});
