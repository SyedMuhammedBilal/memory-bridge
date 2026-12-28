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
    assert.ok(paths.includes(".cursor/rules/memory-bridge.mdc"));
    assert.ok(paths.includes(".cursorrules"));
    const scoped = rendered.files.find((item) =>
      item.relativePath.endsWith(".mdc") && item.content.includes("src/**/*.ts"),
    );
    assert.ok(scoped);
    assert.match(scoped?.content ?? "", /alwaysApply: false/);
    assert.match(scoped?.content ?? "", /globs: src\/\*\*\/\*\.ts, tests\/\*\*\/\*\.ts/);
  });
});
