import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { jsonAdapter } from "../../src/adapters/json.js";
import { mem0Adapter } from "../../src/adapters/mem0.js";
import { convertMemory } from "../../src/convert.js";
import { detectPath } from "../../src/detect.js";
import { lintFixPath } from "../../src/lint-fix.js";
import { lintPath } from "../../src/lint.js";
import { SCHEMA_VERSION } from "../../src/schema.js";
import { context, file, repoRoot, tempDir, writeTree } from "../helpers.js";

const exportDoc = {
  memories: [
    {
      id: "m1",
      memory: "The maintainer prefers concise PR summaries.",
      created_at: "2026-03-12T08:00:00.000Z",
      user_id: "harborlight",
      categories: ["profile"],
      metadata: { tags: ["maintainer"] },
    },
    {
      id: "m2",
      memory: "Priya Shah owns the billing ledger.",
      created_at: "2026-06-01T00:00:00.000Z",
      user_id: "harborlight",
      categories: ["world"],
      metadata: {
        entityKind: "Person",
        entityName: "Priya Shah",
        memoryBridgeSource: {
          adapter: "grok-bot",
          path: "memory.md",
          section: "Person: Priya Shah",
        },
      },
    },
  ],
};

const canonical = {
  schemaVersion: SCHEMA_VERSION,
  entries: [
    {
      id: "mb_abc",
      category: "behavior",
      content: "Always run npm test.",
    },
  ],
};

describe("mem0 adapter", () => {
  it("detects Mem0 JSON objects and arrays", () => {
    const objectMatch = mem0Adapter.detect(
      context([file("memories.json", JSON.stringify(exportDoc))]),
    );
    assert.ok(objectMatch);
    assert.equal(objectMatch?.adapter, "mem0");

    const arrayMatch = mem0Adapter.detect(
      context([file("export.json", JSON.stringify(exportDoc.memories))]),
    );
    assert.ok(arrayMatch);
  });

  it("does not collide with canonical memory-bridge JSON", () => {
    const mem0Match = mem0Adapter.detect(
      context([file("memory.json", JSON.stringify(canonical))]),
    );
    assert.equal(mem0Match, undefined);
    const jsonMatch = jsonAdapter.detect(
      context([file("memories.json", JSON.stringify(exportDoc))]),
    );
    assert.equal(jsonMatch, undefined);
  });

  it("preserves timestamps, categories, metadata, entities, and provenance", () => {
    const document = mem0Adapter.parse(
      context([file("memories.json", JSON.stringify(exportDoc))]),
    );
    const profile = document.entries.find((entry) =>
      entry.content.includes("concise PR summaries"),
    );
    assert.equal(profile?.category, "profile");
    assert.equal(profile?.learnedAt, "2026-03-12");
    assert.ok(profile?.tags?.includes("mem0:user_id:harborlight"));
    assert.ok(profile?.tags?.includes("mem0:tag:maintainer"));

    const person = document.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(person?.source?.adapter, "grok-bot");
    assert.equal(person?.source?.path, "memory.md");
  });

  it("renders Mem0 JSON and round-trips metadata provenance", () => {
    const document = mem0Adapter.parse(
      context([file("memories.json", JSON.stringify(exportDoc))]),
    );
    const rendered = mem0Adapter.render(document);
    assert.equal(rendered.files[0]?.relativePath, "memories.json");
    const parsed = JSON.parse(rendered.files[0]?.content ?? "") as {
      memories: Array<{
        memory: string;
        created_at?: string;
        metadata?: { memoryBridgeSource?: { adapter?: string } };
      }>;
    };
    assert.ok(Array.isArray(parsed.memories));
    const person = parsed.memories.find((item) =>
      item.memory.includes("billing ledger"),
    );
    assert.equal(person?.created_at, "2026-06-01T00:00:00.000Z");
    assert.equal(person?.metadata?.memoryBridgeSource?.adapter, "grok-bot");

    const roundTrip = mem0Adapter.parse(
      context([
        file("memories.json", rendered.files[0]?.content ?? ""),
      ]),
    );
    const restored = roundTrip.entries.find(
      (entry) => entry.entity?.name === "Priya Shah",
    );
    assert.equal(restored?.source?.adapter, "grok-bot");
    assert.equal(restored?.learnedAt, "2026-06-01");
  });

  it("round-trips provenance through grok-bot, markdown, windsurf, and json", async () => {
    const input = path.join(repoRoot, "examples/mem0");
    for (const target of ["grok-bot", "markdown", "windsurf", "json"] as const) {
      const converted = await convertMemory({
        from: "mem0",
        to: target,
        input,
      });
      const dir = await tempDir();
      const files: Record<string, string> = {};
      for (const item of converted.files) files[item.relativePath] = item.content;
      await writeTree(dir, files);
      const back = await convertMemory({
        from: target,
        to: "mem0",
        input: dir,
      });
      const person = back.document.entries.find(
        (entry) => entry.entity?.name === "Priya Shah",
      );
      assert.equal(person?.learnedAt, "2026-06-01");
      assert.equal(person?.source?.adapter, "mem0");
      const rendered = back.files.map((item) => item.content).join("\n");
      assert.match(rendered, /memoryBridgeSource/);
      assert.match(rendered, /2026-06-01/);
    }
  });

  it("detects the Mem0 example without treating canonical JSON as Mem0", async () => {
    const matches = await detectPath(path.join(repoRoot, "examples/mem0"));
    assert.equal(matches[0]?.adapter, "mem0");
    const dir = await tempDir();
    await writeTree(dir, {
      "memory.json": JSON.stringify(canonical, null, 2),
    });
    const jsonMatches = await detectPath(dir);
    assert.equal(jsonMatches[0]?.adapter, "json");
    assert.equal(
      jsonMatches.some((match) => match.adapter === "mem0"),
      false,
    );
  });

  it("lints Mem0 exports and keeps lint --fix in Mem0 JSON", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "memories.json": JSON.stringify(
        {
          memories: [
            {
              id: "a",
              memory: "Always run npm test before opening a pull request.",
              created_at: "2026-06-01T00:00:00.000Z",
              categories: ["behavior"],
            },
            {
              id: "b",
              memory: "Always run npm test before opening a pull request.",
              created_at: "2026-03-12T00:00:00.000Z",
              categories: ["behavior"],
            },
          ],
        },
        null,
        2,
      ),
    });
    const result = await lintPath(dir, { from: "mem0" });
    assert.ok(result.adapters.includes("mem0"));
    assert.ok(result.findings.some((finding) => finding.code === "duplicate"));

    const preview = await lintFixPath(dir, { from: "mem0", dryRun: true });
    assert.ok(preview.fixes.some((fix) => fix.kind === "collapse-duplicate"));
    const changed = preview.filesChanged.find(
      (item) => item.relativePath === "memories.json",
    );
    assert.ok(changed);
    const parsed = JSON.parse(changed?.content ?? "") as {
      memories?: unknown[];
      schemaVersion?: string;
    };
    assert.equal(parsed.schemaVersion, undefined);
    assert.ok(Array.isArray(parsed.memories));
    assert.equal(parsed.memories?.length, 1);
  });
});
