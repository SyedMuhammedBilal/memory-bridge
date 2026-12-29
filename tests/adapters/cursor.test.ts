import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cursorAdapter } from "../../src/adapters/cursor.js";
import { context, file } from "../helpers.js";

const mdc = `---
description: TypeScript conventions
globs: src/**/*.ts, tests/**/*.ts
alwaysApply: false
---

- Use named exports, not default exports.
- Prefer unknown over any.
`;

describe("cursor adapter", () => {
  it("detects mdc rules and legacy cursorrules", () => {
    const match = cursorAdapter.detect(
      context([
        file(".cursor/rules/typescript.mdc", mdc),
        file(".cursorrules", "Always run npm test."),
      ]),
    );
    assert.ok(match);
    assert.equal(match?.adapter, "cursor");
    assert.equal(match?.files.length, 2);
  });

  it("preserves frontmatter as tags and parses bullets", () => {
    const document = cursorAdapter.parse(
      context([file(".cursor/rules/typescript.mdc", mdc)]),
    );
    assert.equal(document.entries.length, 2);
    const first = document.entries[0];
    assert.equal(first?.category, "behavior");
    assert.ok(first?.tags?.includes("cursor:alwaysApply:false"));
    assert.ok(first?.tags?.includes("cursor:glob:src/**/*.ts"));
    assert.ok(first?.tags?.includes("cursor:glob:tests/**/*.ts"));
    assert.equal(first?.source?.section, "TypeScript conventions");
  });

  it("parses legacy .cursorrules as always-apply behavior", () => {
    const document = cursorAdapter.parse(
      context([
        file(
          ".cursorrules",
          "- (learned 2026-04-02) Always run npm test before opening a pull request.",
        ),
      ]),
    );
    assert.equal(document.entries[0]?.learnedAt, "2026-04-02");
    assert.ok(document.entries[0]?.tags?.includes("cursor:legacy"));
  });

  it("renders mdc frontmatter and legacy rules", () => {
    const document = cursorAdapter.parse(
      context([file(".cursor/rules/typescript.mdc", mdc)]),
    );
    const rendered = cursorAdapter.render(document);
    const paths = rendered.files.map((item) => item.relativePath);
    assert.equal(paths.includes(".cursorrules"), false);
    const scoped = rendered.files.find((item) =>
      item.relativePath.endsWith(".mdc") && item.content.includes("src/**/*.ts"),
    );
    assert.ok(scoped);
    assert.match(scoped?.content ?? "", /alwaysApply: false/);
    assert.match(scoped?.content ?? "", /globs: src\/\*\*\/\*\.ts, tests\/\*\*\/\*\.ts/);
  });

  it("reads modified dates, entity prefixes, and original provenance", () => {
    const document = cursorAdapter.parse(
      context([
        file(
          ".cursor/rules/world.mdc",
          `---
description: World facts
alwaysApply: true
modified: 2026-04-02T00:00:00.000Z
---

- [Person: Priya Shah] Priya Shah owns the billing ledger. <!-- mb-source {"adapter":"grok-bot","path":"memory.md","section":"Person: Priya Shah"} -->
`,
        ),
      ]),
    );
    const entry = document.entries[0];
    assert.equal(entry?.learnedAt, "2026-04-02");
    assert.equal(entry?.entity?.kind, "Person");
    assert.equal(entry?.entity?.name, "Priya Shah");
    assert.equal(entry?.content, "Priya Shah owns the billing ledger.");
    assert.equal(entry?.source?.adapter, "grok-bot");
    assert.equal(entry?.source?.path, "memory.md");
    assert.equal(entry?.source?.section, "Person: Priya Shah");
  });

  it("does not classify generated always-apply rules as profile", () => {
    const rendered = cursorAdapter.render({
      schemaVersion: "1.0",
      entries: [
        {
          id: "mb_behavior",
          category: "behavior",
          content: "Always run npm test before opening a pull request.",
        },
      ],
    });
    const parsed = cursorAdapter.parse(
      context(
        rendered.files.map((item) => file(item.relativePath, item.content)),
      ),
    );
    assert.equal(parsed.entries[0]?.category, "behavior");
    assert.equal(
      parsed.entries.some((entry) => entry.category === "profile"),
      false,
    );
  });
});
