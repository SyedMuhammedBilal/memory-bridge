import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { jsonAdapter } from "../../src/adapters/json.js";
import { SCHEMA_VERSION } from "../../src/schema.js";
import { context, file } from "../helpers.js";

const canonical = {
  schemaVersion: SCHEMA_VERSION,
  entries: [
    {
      id: "mb_abc",
      category: "behavior",
      content: "Always run npm test.",
      learnedAt: "2026-04-02",
      source: { adapter: "codex", path: "AGENTS.md", section: "Behavior" },
    },
  ],
};

describe("json adapter", () => {
  it("detects canonical JSON", () => {
    const match = jsonAdapter.detect(
      context([file("memory.json", JSON.stringify(canonical))]),
    );
    assert.ok(match);
    assert.equal(match?.adapter, "json");
    assert.deepEqual(match?.files, ["memory.json"]);
  });

  it("ignores unrelated JSON", () => {
    const match = jsonAdapter.detect(
      context([file("package.json", '{"name":"demo"}')]),
    );
    assert.equal(match, undefined);
  });

  it("parses and validates canonical documents", () => {
    const document = jsonAdapter.parse(
      context([file("memory.json", JSON.stringify(canonical))]),
    );
    assert.equal(document.schemaVersion, "1.0");
    assert.equal(document.entries[0]?.learnedAt, "2026-04-02");
    assert.equal(document.entries[0]?.source?.adapter, "codex");
  });

  it("rejects invalid schema versions", () => {
    assert.throws(
      () =>
        jsonAdapter.parse(
          context([
            file(
              "memory.json",
              JSON.stringify({ schemaVersion: "0.9", entries: [] }),
            ),
          ]),
        ),
      /schemaVersion/,
    );
  });

  it("renders pretty canonical JSON", () => {
    const rendered = jsonAdapter.render({
      schemaVersion: SCHEMA_VERSION,
      entries: canonical.entries as never,
    });
    assert.equal(rendered.files[0]?.relativePath, "memory.json");
    const parsed = JSON.parse(rendered.files[0]?.content ?? "");
    assert.equal(parsed.schemaVersion, "1.0");
    assert.equal(parsed.entries[0].content, "Always run npm test.");
  });
});
