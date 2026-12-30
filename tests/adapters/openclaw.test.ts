import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { openclawAdapter } from "../../src/adapters/openclaw.js";
import { convertMemory } from "../../src/convert.js";
import { detectPath } from "../../src/detect.js";
import { lintFixPath } from "../../src/lint-fix.js";
import { lintPath } from "../../src/lint.js";
import { context, file, repoRoot, tempDir, writeTree } from "../helpers.js";

const user = `# User

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.
`;

const soul = `# Soul

## Behavior
- Always run npm test before opening a pull request.
`;

const memory = `# Memory

## World

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"Person: Priya Shah"} -->
`;

const daily = `# 2026-12-20

- Migrating Harborlight memories from Claude Code to other agents.
`;

describe("openclaw adapter", () => {
  it("detects USER.md, SOUL.md, and dated memory logs", () => {
    const match = openclawAdapter.detect(
      context([
        file("USER.md", user),
        file("SOUL.md", soul),
        file("MEMORY.md", memory),
        file("memory/2026-12-20.md", daily),
      ]),
    );
    assert.ok(match);
    assert.equal(match?.adapter, "openclaw");
    assert.ok((match?.confidence ?? 0) >= 0.95);

    const datedOnly = openclawAdapter.detect(
      context([
        file("MEMORY.md", memory),
        file("memory/2026-12-20.md", daily),
      ]),
    );
    assert.ok(datedOnly);
  });

  it("does not false-positive on generic Markdown or Claude Code layouts", async () => {
    const generic = openclawAdapter.detect(
      context([
        file("README.md", "# Notes\n\n- Remember to write tests.\n"),
        file("MEMORY.md", "# Memory\n\n- Portable Harborlight memory.\n"),
      ]),
    );
    assert.equal(generic, undefined);

    const claude = await detectPath(path.join(repoRoot, "examples/claude-code"));
    assert.equal(
      claude.some((match) => match.adapter === "openclaw"),
      false,
    );
    const markdown = await detectPath(path.join(repoRoot, "examples/markdown"));
    assert.equal(
      markdown.some((match) => match.adapter === "openclaw"),
      false,
    );
  });

  it("maps USER.md, SOUL.md, MEMORY.md, and dated logs with learnedAt", () => {
    const document = openclawAdapter.parse(
      context([
        file("USER.md", user),
        file("SOUL.md", soul),
        file("MEMORY.md", memory),
        file("memory/2026-12-20.md", daily),
      ]),
    );
    const profile = document.entries.find((entry) =>
      entry.content.includes("concise PR summaries"),
    );
    assert.equal(profile?.category, "profile");
    assert.equal(profile?.learnedAt, "2026-03-12");

    const behavior = document.entries.find((entry) =>
      entry.content.includes("npm test"),
    );
    assert.equal(behavior?.category, "behavior");

    const person = document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.source?.adapter, "grok-bot");

    const log = document.entries.find((entry) =>
      entry.content.includes("Migrating Harborlight"),
    );
    assert.equal(log?.learnedAt, "2026-12-20");
    assert.ok(log?.tags?.includes("openclaw:daily"));
  });

  it("renders OpenClaw files and round-trips without generated-artifact leaks", () => {
    const document = openclawAdapter.parse(
      context([
        file("USER.md", user),
        file("SOUL.md", soul),
        file("MEMORY.md", memory),
        file("memory/2026-12-20.md", daily),
      ]),
    );
    const rendered = openclawAdapter.render(document);
    const paths = rendered.files.map((item) => item.relativePath);
    assert.ok(paths.includes("USER.md"));
    assert.ok(paths.includes("SOUL.md"));
    assert.ok(paths.includes("MEMORY.md"));
    assert.ok(paths.includes("memory/2026-12-20.md"));

    const parsed = openclawAdapter.parse(
      context(rendered.files.map((item) => file(item.relativePath, item.content))),
    );
    assert.equal(
      parsed.entries.some((entry) =>
        /converted by memory-bridge/i.test(entry.content),
      ),
      false,
    );
    const log = parsed.entries.find((entry) =>
      entry.content.includes("Migrating Harborlight"),
    );
    assert.equal(log?.learnedAt, "2026-12-20");
  });

  it("round-trips provenance through grok-bot, claude-code, markdown, and json", async () => {
    const input = path.join(repoRoot, "examples/openclaw");
    for (const target of ["grok-bot", "claude-code", "markdown", "json"] as const) {
      const converted = await convertMemory({
        from: "openclaw",
        to: target,
        input,
      });
      const dir = await tempDir();
      const files: Record<string, string> = {};
      for (const item of converted.files) files[item.relativePath] = item.content;
      await writeTree(dir, files);
      const back = await convertMemory({
        from: target,
        to: "openclaw",
        input: dir,
      });
      const person = back.document.entries.find(
        (entry) => entry.entity?.name === "Priya Shah",
      );
      assert.equal(person?.learnedAt, "2026-06-01");
      assert.equal(person?.source?.adapter, "openclaw");
      const rendered = back.files.map((item) => item.content).join("\n");
      assert.match(rendered, /Priya Shah/);
      assert.match(rendered, /learned 2026-06-01|2026-06-01/);
    }
  });

  it("detects the OpenClaw example as openclaw first", async () => {
    const matches = await detectPath(path.join(repoRoot, "examples/openclaw"));
    assert.equal(matches[0]?.adapter, "openclaw");
  });

  it("includes OpenClaw files in multi-tool lint and supports lint --fix", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "CLAUDE.md": `# CLAUDE.md

## Behavior
- Always use pnpm for installs.
`,
      "SOUL.md": `# Soul

## Behavior
- Never use pnpm for installs.
- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
`,
      "USER.md": user,
    });
    const result = await lintPath(dir);
    assert.ok(result.adapters.includes("claude-code"));
    assert.ok(result.adapters.includes("openclaw"));
    assert.ok(
      result.findings.some((finding) => finding.code === "contradiction"),
    );

    const preview = await lintFixPath(dir, { from: "openclaw", dryRun: true });
    assert.ok(preview.fixes.some((fix) => fix.kind === "collapse-duplicate"));
  });
});
