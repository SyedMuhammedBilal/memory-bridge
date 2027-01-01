import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claudeCodeAdapter } from "../../src/adapters/claude-code.js";
import { context, file } from "../helpers.js";

const claudeMd = `# Harborlight

## Profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## Behavior
- Always run npm test before opening a pull request.
`;

const memoryIndex = `# Memory
- [User role](memory/user_role.md) — staff engineer
`;

const topic = `---
name: user-role
description: Role
modified: 2026-03-12T18:04:00.000Z
---

The maintainer is a staff engineer.
`;

describe("claude-code adapter", () => {
  it("detects CLAUDE.md and memory files", () => {
    const match = claudeCodeAdapter.detect(
      context([
        file("CLAUDE.md", claudeMd),
        file("MEMORY.md", memoryIndex),
        file("memory/user_role.md", topic),
        file(".claude/rules/testing.md", "- Use node:test."),
      ]),
    );
    assert.ok(match);
    assert.equal(match?.adapter, "claude-code");
    assert.ok((match?.confidence ?? 0) >= 0.9);
  });

  it("does not treat generic README.md files under memory/ as Claude memory", () => {
    const match = claudeCodeAdapter.detect(
      context([
        file("CLAUDE.md", claudeMd),
        file(
          "packages/next/src/lib/memory/README.md",
          "# Debug Memory Usage\n\n- Print heap snapshots.\n",
        ),
      ]),
    );
    assert.ok(match);
    assert.equal(
      match?.files.includes("packages/next/src/lib/memory/README.md"),
      false,
    );
  });

  it("parses categories, dates, and topic frontmatter", () => {
    const document = claudeCodeAdapter.parse(
      context([
        file("CLAUDE.md", claudeMd),
        file("MEMORY.md", memoryIndex),
        file("memory/user_role.md", topic),
      ]),
    );
    const profile = document.entries.find((entry) =>
      entry.content.includes("concise PR summaries"),
    );
    assert.equal(profile?.category, "profile");
    assert.equal(profile?.learnedAt, "2026-03-12");
    assert.equal(profile?.source?.adapter, "claude-code");
    assert.equal(profile?.source?.path, "CLAUDE.md");

    const topicEntry = document.entries.find(
      (entry) => entry.source?.path === "memory/user_role.md",
    );
    assert.equal(topicEntry?.learnedAt, "2026-03-12");
    assert.match(topicEntry?.content ?? "", /staff engineer/);
  });

  it("renders CLAUDE.md, MEMORY.md, and topic files", () => {
    const document = claudeCodeAdapter.parse(
      context([file("CLAUDE.md", claudeMd)]),
    );
    const rendered = claudeCodeAdapter.render(document);
    const paths = rendered.files.map((item) => item.relativePath);
    assert.ok(paths.includes("CLAUDE.md"));
    assert.ok(paths.includes("MEMORY.md"));
    const claude = rendered.files.find((item) => item.relativePath === "CLAUDE.md");
    assert.match(claude?.content ?? "", /## Behavior/);
    assert.match(claude?.content ?? "", /learned 2026-03-12/);
  });

  it("does not parse MEMORY.md index lines or source comments as entries", () => {
    const document = claudeCodeAdapter.parse(
      context([
        file("CLAUDE.md", claudeMd),
        file(
          "MEMORY.md",
          `# Memory

Index of durable memories converted by memory-bridge.

- [User role](memory/user_role.md)
`,
        ),
        file(
          "memory/user_role.md",
          `---
name: user-role
modified: 2026-03-12T18:04:00.000Z
---

# User role

The maintainer is a staff engineer. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"user_profile"} -->
`,
        ),
      ]),
    );
    assert.equal(
      document.entries.some((entry) => entry.source?.path === "MEMORY.md"),
      false,
    );
    assert.equal(
      document.entries.some((entry) => entry.content.includes("mb-source")),
      false,
    );
    const topic = document.entries.find((entry) =>
      entry.content.includes("staff engineer"),
    );
    assert.equal(topic?.source?.adapter, "grok-bot");
    assert.equal(topic?.source?.path, "memory.md");
  });
});
