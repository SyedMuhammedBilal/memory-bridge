import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { diffDocuments, diffPaths } from "../src/diff.js";
import { createEntry } from "../src/normalize.js";
import { SCHEMA_VERSION } from "../src/schema.js";
import { repoRoot } from "./helpers.js";

describe("diff", () => {
  it("reports shared, unique, and changed entries", () => {
    const left = {
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({
          category: "behavior",
          content: "Always run npm test before opening a pull request.",
        }),
        createEntry({
          category: "world",
          content: "Harborlight invoices are generated nightly at 02:00 UTC.",
          entity: { kind: "Project", name: "Harborlight" },
        }),
        createEntry({
          category: "note",
          content: "Demo codeword is violet-kestrel.",
        }),
      ],
    };
    const right = {
      schemaVersion: SCHEMA_VERSION,
      entries: [
        createEntry({
          category: "behavior",
          content: "Always run npm test before opening a pull request.",
        }),
        createEntry({
          category: "world",
          content: "Harborlight invoices are generated nightly at 03:00 UTC.",
          entity: { kind: "Project", name: "Harborlight" },
        }),
        createEntry({
          category: "profile",
          content: "The team works in America/Los_Angeles.",
        }),
      ],
    };

    const result = diffDocuments(left, right);
    assert.equal(result.shared.length, 1);
    assert.equal(result.changed.length, 1);
    assert.match(result.changed[0]?.left.content ?? "", /02:00/);
    assert.match(result.changed[0]?.right.content ?? "", /03:00/);
    assert.equal(result.onlyLeft.length, 1);
    assert.match(result.onlyLeft[0]?.content ?? "", /violet-kestrel/);
    assert.equal(result.onlyRight.length, 1);
    assert.match(result.onlyRight[0]?.content ?? "", /Los_Angeles/);
  });

  it("diffs grok-bot and markdown examples", async () => {
    const result = await diffPaths({
      left: path.join(repoRoot, "examples/grok-bot"),
      right: path.join(repoRoot, "examples/markdown"),
      leftFrom: "grok-bot",
      rightFrom: "markdown",
    });
    assert.equal(result.left.adapter, "grok-bot");
    assert.equal(result.right.adapter, "markdown");
    assert.ok(result.shared.length >= 3);
    assert.ok(result.onlyLeft.length >= 1);
    assert.ok(
      result.onlyLeft.some((entry) =>
        entry.content.includes("America/Los_Angeles"),
      ),
    );
  });
});
