import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { lintReferences } from "../src/lint-refs.js";
import { lintPath } from "../src/lint.js";
import { createEntry } from "../src/normalize.js";
import { repoRoot, tempDir, writeTree } from "./helpers.js";

const entry = (content: string, sourcePath?: string) =>
  createEntry({
    category: "behavior",
    content,
    ...(sourcePath
      ? { source: { adapter: "codex", path: sourcePath } }
      : {}),
  });

async function messages(
  root: string,
  content: string,
  sourcePath?: string,
): Promise<string[]> {
  const findings = await lintReferences(root, [entry(content, sourcePath)]);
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

  it("accepts scripts defined in workspace package.json files", async () => {
    const root = await tempDir();
    await writeTree(root, {
      "package.json": JSON.stringify({
        workspaces: ["packages/*", "apps/*"],
        scripts: { build: "x" },
      }),
      "packages/next/package.json": JSON.stringify({
        scripts: { "test-unit": "x", types: "x" },
      }),
      "apps/vscode/package.json": JSON.stringify({
        scripts: { lint: "x" },
      }),
    });
    assert.deepEqual(
      await messages(
        root,
        "Run `npm run build`, `pnpm run test-unit`, `yarn run types`, and `npm run lint`. Then npm run missing-script.",
      ),
      ['Missing package.json script "missing-script"'],
    );
  });

  it("reads pnpm-workspace.yaml globs and libs/* package scripts", async () => {
    const root = await tempDir();
    await writeTree(root, {
      "package.json": JSON.stringify({ scripts: { build: "x" } }),
      "pnpm-workspace.yaml": "packages:\n  - 'libs/*'\n  - packages/*\n",
      "libs/shared/package.json": JSON.stringify({ scripts: { "check-types": "x" } }),
      "packages/cli/package.json": JSON.stringify({ scripts: { "dev-cli": "x" } }),
    });
    assert.deepEqual(
      await messages(root, "Run pnpm run check-types and npm run dev-cli and npm run gone."),
      ['Missing package.json script "gone"'],
    );
  });

  it("finds packages/* scripts when workspaces are undeclared", async () => {
    const root = await tempDir();
    await writeTree(root, {
      "package.json": JSON.stringify({ scripts: { build: "x" } }),
      "packages/next/package.json": JSON.stringify({ scripts: { "test-unit": "x" } }),
    });
    assert.deepEqual(
      await messages(root, "Run npm run test-unit after npm run build."),
      [],
    );
  });

  it("resolves subpackage-relative and doc-relative paths", async () => {
    const root = await tempDir();
    await writeTree(root, {
      "package.json": JSON.stringify({
        workspaces: ["packages/*", "apps/*", "libs/*"],
      }),
      "packages/next/package.json": "{}",
      "packages/next/src/cli/next-dev.ts": "",
      "apps/vscode/package.json": "{}",
      "apps/vscode/src/extension.ts": "",
      "libs/ui/package.json": "{}",
      "libs/ui/partners/readme.md": "",
      "docs/AGENTS.md": "",
      "docs/guide.md": "",
    });
    assert.deepEqual(
      await messages(
        root,
        "Edit `src/cli/next-dev.ts`, `src/extension.ts`, and `partners/`. See `guide.md`.",
      ),
      [],
    );
    assert.deepEqual(
      await messages(root, "See `guide.md` and `missing-guide.md`.", "docs/AGENTS.md"),
      ['Missing path "missing-guide.md"'],
    );
  });

  it("still reports dead paths that exist in no workspace root", async () => {
    const root = await tempDir();
    await writeTree(root, {
      "package.json": JSON.stringify({ workspaces: ["packages/*"] }),
      "packages/next/package.json": "{}",
      "packages/next/src/cli/next-dev.ts": "",
      "sdk/packages/llms/src/providers/index.ts": "",
    });
    assert.deepEqual(
      await messages(
        root,
        "Put providers in `src/api/providers/`. Keep `legacyRunEngineWorker.server.ts` working. Edit `src/cli/next-dev.ts`.",
      ),
      [
        'Missing path "src/api/providers/"',
        'Missing path "legacyRunEngineWorker.server.ts"',
      ],
    );
  });

  it("ignores GitHub slugs, branch prefixes, bare extensions, and scheme-less URLs", async () => {
    const root = await tempDir();
    await writeTree(root, { "src/exists.ts": "" });
    assert.deepEqual(
      await messages(
        root,
        "See `vercel/next.js`, `anthropics/claude-code`, `triggerdotdev/trigger.dev`, `feat/`, `fix/login`, `chore/`, `docs/`, `refactor/`, `release/`, `hotfix/`, `.js`, `.ts`, `.md`, `.tsx`, `.json`, `docs.example.com/guide.md`, `www.x.com/a.md`, and `src/exists.ts.`.",
      ),
      [],
    );
  });

  it("skips negated do-not-add path instructions but still flags active missing paths", async () => {
    const root = await tempDir();
    await writeTree(root, { "src/cli.ts": "" });
    assert.deepEqual(
      await messages(
        root,
        "Don't add `.changeset/`. Never re-add `.github/dependabot.yml`. Do not create `legacy/`. The `old-api/` folder was removed.",
      ),
      [],
    );
    assert.deepEqual(
      await messages(
        root,
        "The tree still hosts `src/api/providers/`. Put providers in `src/api/providers/`.",
      ),
      ['Missing path "src/api/providers/"'],
    );
  });

  it("does not treat generic README.md under memory/ as a lint target", async () => {
    const root = await tempDir();
    await writeTree(root, {
      "CLAUDE.md": "# CLAUDE.md\n\n## Behavior\n- Always run tests.\n",
      "packages/next/src/lib/memory/README.md":
        "# Debug Memory Usage\n\n- See `src/gone.ts` and `legacyRunEngineWorker.server.ts`.\n",
      "README.md": "# Project\n\n- Edit `src/also-gone.ts`.\n",
    });
    const result = await lintPath(root);
    assert.equal(
      result.files.some((file) => file.toLowerCase().endsWith("readme.md")),
      false,
    );
    assert.equal(
      result.findings.some((finding) =>
        /src\/gone\.ts|legacyRunEngineWorker\.server\.ts|src\/also-gone\.ts/.test(
          finding.message,
        ),
      ),
      false,
    );
  });
});
