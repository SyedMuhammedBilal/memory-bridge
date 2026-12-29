# Contributing

Thanks for helping make memory-bridge easier to fork. The fastest useful PR is a new adapter: one source file, one test file, and a one-line registry export.

## Setup

```bash
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git
cd memory-bridge
npm install
npm run typecheck
npm test
```

Node.js 20 or newer is required. The CLI compiles to `dist/`. There are no runtime dependencies.

## Add an adapter

1. Create `src/adapters/<name>.ts`.
2. Export a `MemoryAdapter` with `name`, `displayName`, `description`, `filePatterns`, `detect`, `parse`, and `render`.
3. Register it in `src/registry.ts`.
4. Add `tests/adapters/<name>.test.ts` covering `detect`, `parse`, and `render`.
5. Add a realistic sample under `examples/<name>/` if the format is user-facing.
6. Run `npm test`.

### Minimal template

```ts
import type { MemoryAdapter } from "../adapter.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import type { MemoryEntry } from "../schema.js";

export const exampleAdapter: MemoryAdapter = {
  name: "example",
  displayName: "Example",
  description: "Short description of the memory format.",
  filePatterns: ["EXAMPLE.md", "**/EXAMPLE.md"],

  detect(context) {
    const files = context.files.filter((file) =>
      file.relativePath.toLowerCase().endsWith("example.md"),
    );
    if (files.length === 0) return undefined;
    return {
      adapter: "example",
      confidence: 0.9,
      files: files.map((file) => file.relativePath),
      reason: "Found EXAMPLE.md.",
    };
  },

  parse(context) {
    const entries: MemoryEntry[] = [];
    for (const file of context.files) {
      if (!file.relativePath.toLowerCase().endsWith("example.md")) continue;
      entries.push(
        ...parseMarkdownFile({
          file,
          adapter: "example",
          fallbackCategory: "note",
        }),
      );
    }
    if (entries.length === 0) {
      throw new Error("No EXAMPLE.md files found.");
    }
    return documentFromEntries(entries);
  },

  render(document) {
    const lines = ["# Example memory", ""];
    for (const entry of document.entries) {
      const date = entry.learnedAt ? `(learned ${entry.learnedAt}) ` : "";
      lines.push(`- ${date}${entry.content}`);
    }
    lines.push("");
    return {
      files: [{ relativePath: "EXAMPLE.md", content: lines.join("\n") }],
    };
  },
};
```

Then in `src/registry.ts`:

```ts
import { exampleAdapter } from "./adapters/example.js";
// add exampleAdapter to the adapters array
```

## Adapter rules

- `parse` must set `source.adapter`, `source.path`, and `source.section` when a heading is known.
- Preserve `learnedAt` as `YYYY-MM-DD` when the source format has a date.
- Map native sections onto `profile`, `behavior`, `world`, `workstream`, or `note`.
- Keep format-specific metadata in `tags` (Cursor uses `cursor:glob:…` and `cursor:alwaysApply`).
- `render` should be deterministic: same canonical document, same files.
- Do not add runtime dependencies unless there is no reasonable alternative.

## Canonical IR

Conversions always go through `schemaVersion: "1.0"`. Deduplication is deterministic: same category, entity, and normalized content collapse to one entry. The earliest `learnedAt` wins.

## Pull requests

- Keep the change focused.
- Include tests for detect/parse/render and at least one cross-adapter conversion if you touch shared parsing.
- Do not publish to npm from a fork unless a maintainer asks.

## Code of conduct

Be precise, be kind, and leave the tree easier to fork than you found it.
