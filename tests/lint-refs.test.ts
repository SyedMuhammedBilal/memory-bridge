import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { lintReferences } from "../src/lint-refs.js";
import { lintPath } from "../src/lint.js";
import { createEntry } from "../src/normalize.js";
import { repoRoot, tempDir, writeTree } from "./helpers.js";

const entry = (content: string) => createEntry({ category: "behavior", content });

async function messages(root: string, content: string): Promise<string[]> {
  const findings = await lintReferences(root, [entry(content)]);
  return findings.map((finding) => finding.message.split(" referenced in:")[0] ?? "");
}

describe("lint references", () => {
  it("reports only missing files and directories", async () => {
    const root = await tempDir();
    await writeTree(root, { "src/cli.ts": "", "src/adapters/a.ts": "" });
    assert.deepEqual(
      await messages(
        root,
        "See `src/cli.ts`, `src/cli.ts:12`, `src/adapters/`, `cli.ts`, `src/gone.ts`, `old/`, `src/missing` and `absent.md`.",
      ),
      [
        'Missing path "src/gone.ts"',
        'Missing path "old/"',
        'Missing path "src/missing"',
        'Missing path "absent.md"',
      ],
    );
  });

  it("ignores URLs, globs, placeholders, flags, packages and identifiers", async () => {
    const root = await tempDir();
    assert.deepEqual(
      await messages(
        root,
        "`https://a.dev/x.md` `http://a.dev` `src/*.ts` `a?.ts` `<name>/x.ts` `{a}/b.ts` `src/...` `--out=a/b.ts` `--fix` `@scope/pkg` `lintPath` `a.b()` `Node.js` `origin/main` `and/or` `~/x.md` `/etc/x.md` `../x.md` `dist/` `node_modules/x.js` `memory/YYYY-MM-DD.md`",
      ),
      [],
    );
  });

  it("reports missing package.json scripts", async () => {
    const root = await tempDir();
    await writeTree(root, { "package.json": '{"scripts":{"build":"x","test:unit":"x"}}' });
    assert.deepEqual(
      await messages(
        root,
        "Run npm run build. Then `pnpm run test:unit`, `yarn run lint`, npm run typecheck, npm run <name>.",
      ),
      [
        'Missing package.json script "lint"',
        'Missing package.json script "typecheck"',
      ],
    );
  });

  it("skips script checks without package.json", async () => {
    assert.deepEqual(await messages(await tempDir(), "`npm run nope`"), []);
  });

  it("surfaces stale findings through lintPath with a source", async () => {
    const root = await tempDir();
    await writeTree(root, { "CLAUDE.md": "- Edit `src/gone.ts` before release.\n" });
    const result = await lintPath(root);
    const stale = result.findings.find((finding) => finding.code === "stale");
    assert.equal(stale?.severity, "warn");
    assert.equal(stale?.source?.path, "CLAUDE.md");
  });

  it("has no false positives on this repository's instruction files", async () => {
    const files = [
      "CLAUDE.md",
      ...["code-review", "design-principles", "project-goals"].map(
        (name) => `.agents/skills/${name}/SKILL.md`,
      ),
    ];
    const entries = await Promise.all(
      files.map(async (file) => entry(await readFile(path.join(repoRoot, file), "utf8"))),
    );
    assert.deepEqual(await lintReferences(repoRoot, entries), []);
  });
});
