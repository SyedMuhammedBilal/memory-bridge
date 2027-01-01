import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { grokBotAdapter } from "../../src/adapters/grok-bot.js";
import { context, file } from "../helpers.js";

const memory = `# Durable memory

## user_profile
- (learned 2026-03-12) The maintainer prefers concise PR summaries.

## behavior
- (learned 2026-04-02) Always run npm test before opening a pull request.

## world
### Person: Priya Shah
- (learned 2026-06-01) Priya Shah owns the billing ledger.

## workstream
- (learned 2026-12-20) Migrating Harborlight memories.

## note
- Demo codeword is violet-kestrel.
`;

describe("grok-bot adapter", () => {
  it("detects BOS durable memory sections", () => {
    const match = grokBotAdapter.detect(context([file("memory.md", memory)]));
    assert.ok(match);
    assert.equal(match?.adapter, "grok-bot");
  });

  it("does not treat generic README.md files under memory/ as grok-bot memory", () => {
    const match = grokBotAdapter.detect(
      context([
        file(
          "packages/next/src/lib/memory/README.md",
          "# Debug Memory Usage\n\n- Print heap snapshots.\n",
        ),
      ]),
    );
    assert.equal(match, undefined);
  });

  it("parses categories, learned dates, and entities", () => {
    const document = grokBotAdapter.parse(context([file("memory.md", memory)]));
    assert.equal(
      document.entries.find((entry) => entry.category === "profile")?.learnedAt,
      "2026-03-12",
    );
    const person = document.entries.find((entry) => entry.entity?.name === "Priya Shah");
    assert.equal(person?.category, "world");
    assert.equal(person?.learnedAt, "2026-06-01");
    assert.equal(
      document.entries.find((entry) => entry.category === "workstream")?.learnedAt,
      "2026-12-20",
    );
  });

  it("renders grok-bot section headers and learned dates", () => {
    const document = grokBotAdapter.parse(context([file("memory.md", memory)]));
    const rendered = grokBotAdapter.render(document);
    const content = rendered.files[0]?.content ?? "";
    assert.equal(rendered.files[0]?.relativePath, "memory.md");
    assert.match(content, /## user_profile/);
    assert.match(content, /## behavior/);
    assert.match(content, /## world/);
    assert.match(content, /### Person: Priya Shah/);
    assert.match(content, /\(learned 2026-03-12\)/);
  });

  it("does not parse (none) placeholders as entries", () => {
    const rendered = grokBotAdapter.render({
      schemaVersion: "1.0",
      entries: [
        {
          id: "mb_tea",
          category: "profile",
          content: "The maintainer likes tea.",
        },
      ],
    });
    const parsed = grokBotAdapter.parse(
      context([file("memory.md", rendered.files[0]?.content ?? "")]),
    );
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0]?.content, "The maintainer likes tea.");
    assert.equal(
      parsed.entries.some((entry) => entry.content === "(none)"),
      false,
    );
  });
});
