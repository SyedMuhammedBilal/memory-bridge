import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { clineAdapter } from "../../src/adapters/cline.js";
import { convertMemory } from "../../src/convert.js";
import { detectPath } from "../../src/detect.js";
import { lintFixPath } from "../../src/lint-fix.js";
import { lintPath } from "../../src/lint.js";
import { context, file, repoRoot, tempDir, writeTree } from "../helpers.js";

const clinerules = `# Cline rules

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- Always run npm test before opening a pull request.
`;

const directoryRule = `## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"Person: Priya Shah"} -->
`;

const roo = `---
description: TypeScript conventions
---

- Prefer unknown over any.
`;

describe("cline adapter", () => {
  it("detects .clinerules files, directories, and .roo/rules markdown", () => {
    const fileMatch = clineAdapter.detect(
      context([file(".clinerules", clinerules)]),
    );
    assert.ok(fileMatch);
    assert.equal(fileMatch?.adapter, "cline");

    const dirMatch = clineAdapter.detect(
      context([
        file(".clinerules/world.md", directoryRule),
        file(".roo/rules/typescript.md", roo),
      ]),
    );
    assert.ok(dirMatch);
    assert.equal(dirMatch?.files.length, 2);
    assert.ok((dirMatch?.confidence ?? 0) >= 0.95);
  });

  it("does not false-positive on generic Markdown", () => {
    const match = clineAdapter.detect(
      context([
        file("README.md", "# Notes\n\n- Remember to write tests.\n"),
        file("docs/guide.md", "## Behavior\n\n- Always run npm test.\n"),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("preserves sections, dates, entities, and provenance", () => {
    const document = clineAdapter.parse(
      context([
        file(".clinerules", clinerules),
        file(".clinerules/world.md", directoryRule),
        file(".roo/rules/typescript.md", roo),
      ]),
    );
    const profile = document.entries.find((entry) =>
      entry.content.includes("concise PR summaries"),
    );
    assert.equal(profile?.category, "profile");
    assert.equal(profile?.learnedAt, "2026-03-12");
    assert.ok(profile?.tags?.includes("cline:file"));

    const person = document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.ok(person?.tags?.includes("cline:directory"));

    const ts = document.entries.find((entry) =>
      entry.content.includes("unknown over any"),
    );
    assert.ok(ts?.tags?.includes("cline:roo"));
    assert.ok(ts?.tags?.includes("cline:description:TypeScript conventions"));
  });

  it("renders .clinerules and .roo/rules without generated-artifact leaks", () => {
    const document = clineAdapter.parse(
      context([
        file(".clinerules", clinerules),
        file(".roo/rules/typescript.md", roo),
      ]),
    );
    const rendered = clineAdapter.render(document);
    const paths = rendered.files.map((item) => item.relativePath);
    assert.ok(paths.includes(".clinerules"));
    assert.ok(paths.some((item) => item.startsWith(".roo/rules/")));

    const parsed = clineAdapter.parse(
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

  it("round-trips provenance through grok-bot, copilot, markdown, and json", async () => {
    const input = path.join(repoRoot, "examples/cline");
    for (const target of ["grok-bot", "copilot", "markdown", "json"] as const) {
      const converted = await convertMemory({
        from: "cline",
        to: target,
        input,
      });
      const dir = await tempDir();
      const files: Record<string, string> = {};
      for (const item of converted.files) files[item.relativePath] = item.content;
      await writeTree(dir, files);
      const back = await convertMemory({
        from: target,
        to: "cline",
        input: dir,
      });
      const person = back.document.entries.find(
        (entry) => entry.entity?.name === "Priya Shah",
      );
      assert.equal(person?.learnedAt, "2026-06-01");
      assert.equal(person?.source?.adapter, "cline");
      const rendered = back.files.map((item) => item.content).join("\n");
      assert.match(rendered, /Priya Shah/);
      assert.match(rendered, /learned 2026-06-01|2026-06-01/);
    }
  });

  it("detects the Cline example without treating README markdown as Cline", async () => {
    const matches = await detectPath(path.join(repoRoot, "examples/cline"));
    assert.equal(matches[0]?.adapter, "cline");
    const generic = await tempDir();
    await writeTree(generic, {
      "README.md": "# Hello\n\n- Just a readme.\n",
    });
    const genericMatches = await detectPath(generic);
    assert.equal(
      genericMatches.some((match) => match.adapter === "cline"),
      false,
    );
  });

  it("includes Cline files in multi-tool lint and supports lint --fix", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "AGENTS.md": `# AGENTS.md

## Behavior
- Always use pnpm for installs.
`,
      ".clinerules": `# Cline rules

## Behavior
- Never use pnpm for installs.
- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
`,
    });
    const result = await lintPath(dir);
    assert.ok(result.adapters.includes("codex"));
    assert.ok(result.adapters.includes("cline"));
    assert.ok(
      result.findings.some((finding) => finding.code === "contradiction"),
    );

    const preview = await lintFixPath(dir, { from: "cline", dryRun: true });
    assert.ok(preview.fixes.some((fix) => fix.kind === "collapse-duplicate"));
  });
});
