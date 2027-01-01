import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { SKIP_DIRS } from "./collect.js";
import type { LintFinding } from "./lint.js";
import { matchFilePattern, normalizeRelative } from "./paths.js";
import type { MemoryEntry } from "./schema.js";

const PATH_CHARS = /^[\w.@()[\]+/-]+$/;
const KNOWN_EXTENSION =
  /\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdc|yml|yaml|toml|sh|py|go|rs|rb|java|kt|swift|c|h|cpp|css|scss|html|sql|txt)$/i;
const FRAMEWORK_NAME = /^[A-Z][A-Za-z0-9]*\.js$/; // Node.js, Next.js
const SCRIPT_RUN = /\b(?:npm|pnpm|yarn)\s+run\s+([^\s`'",;()]+)/g;
const BARE_EXTENSION = /^\.[A-Za-z0-9]+$/;
const BRANCH_PREFIX =
  /^(?:feat|fix|chore|docs|refactor|release|hotfix)\/(?:[\w-]+)?$/i;
const SCHEMELESS_HOST =
  /^(?:www\.)?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const REPO_DOT_SUFFIX = /\.(?:js|dev|io|ai)$/i;
const LOCAL_PATH_PREFIXES = new Set([
  "src",
  "lib",
  "libs",
  "app",
  "apps",
  "packages",
  "package",
  "dist",
  "docs",
  "doc",
  "test",
  "tests",
  "scripts",
  "script",
  "bin",
  "public",
  "assets",
  "components",
  "pages",
  "server",
  "client",
  "internal",
  "cmd",
  "pkg",
  "vendor",
  "tools",
  "utils",
  "crates",
  "examples",
  "example",
  "fixtures",
  "config",
  "configs",
  "memory",
  "memories",
  "skills",
  ".github",
  ".agents",
  ".claude",
  ".cursor",
  ".changeset",
  ".husky",
]);
const DEFAULT_WORKSPACE_GLOBS = ["packages/*", "apps/*", "libs/*"];
const WORKSPACE_SCAN_DEPTH = 4;
const NEGATED_EXISTENCE =
  /\b(?:don't|do not|dont|never)\s+(?:re-?)?(?:add|create|recreate|restore|reintroduce|introduce)\b|\b(?:removed|deprecated|deleted)\b|\b(?:should|must)\s+not\s+exist\b|\bno longer\s+(?:exists?|present)\b/i;

interface PackageManifest {
  scripts?: Record<string, unknown>;
  workspaces?: unknown;
}

interface LintRoots {
  root: string;
  packageRoots: string[];
}

/** Flags backticked repo paths and `run <script>` references that no longer exist. */
export async function lintReferences(
  inputPath: string,
  entries: MemoryEntry[],
): Promise<LintFinding[]> {
  const absolute = path.resolve(inputPath);
  const root = (await stat(absolute)).isFile() ? path.dirname(absolute) : absolute;
  const lintRoots = await discoverLintRoots(root);
  const scripts = await readScripts(lintRoots);
  let names: Set<string> | undefined;
  const findings: LintFinding[] = [];

  for (const entry of entries) {
    const ruleDir = path.resolve(root, path.dirname(entry.source?.path ?? "."));
    const searchRoots = uniquePaths([root, ruleDir, ...lintRoots.packageRoots]);
    const report = (what: string) => {
      const excerpt = entry.content.replace(/\s+/g, " ").trim();
      findings.push({
        severity: "warn",
        code: "stale",
        message: `${what} referenced in: ${excerpt.length > 88 ? `${excerpt.slice(0, 87)}…` : excerpt}`,
        ids: [entry.id],
        content: entry.content,
        ...(entry.source ? { source: entry.source, sources: [entry.source] } : {}),
      });
    };

    for (const candidate of pathCandidates(entry.content)) {
      if (isNegatedPathMention(entry.content, candidate)) continue;
      if (await existsInRoots(searchRoots, candidate)) continue;
      if (candidate.includes("/")) {
        // Skips `origin/main`, `and/or`: no extension, no trailing slash, unknown top folder.
        const first = candidate.replace(/^\.\//, "").split("/")[0] ?? "";
        const looksLikePath =
          candidate.endsWith("/") ||
          KNOWN_EXTENSION.test(candidate) ||
          LOCAL_PATH_PREFIXES.has(first.toLowerCase()) ||
          (await firstSegmentExists(searchRoots, first));
        if (!looksLikePath) continue;
        if (await isGithubSlug(candidate, searchRoots)) continue;
      } else {
        // A bare file name may live in any folder.
        names ??= await fileNames(root);
        if (names.has(candidate)) continue;
      }
      report(`Missing path "${candidate}"`);
    }

    if (!scripts) continue;
    const referenced = new Set(
      [...entry.content.matchAll(SCRIPT_RUN)].map((match) =>
        (match[1] ?? "").replace(/[.:!?]+$/, ""),
      ),
    );
    for (const name of referenced) {
      if (!/^\w[\w:.-]*$/.test(name) || scripts.has(name)) continue;
      report(`Missing package.json script "${name}"`);
    }
  }
  return findings;
}

function pathCandidates(content: string): Set<string> {
  const candidates = new Set<string>();
  for (const match of content.replace(/```/g, " ").matchAll(/`([^`]+)`/g)) {
    const raw = (match[1] ?? "").replace(/(:\d+)+$|#L\d+.*$/, "");
    // Keep `src/...` placeholders intact; only strip sentence punctuation.
    const token = raw.includes("...") ? raw : raw.replace(/[.:;,!?]+$/, "");
    if (!PATH_CHARS.test(token) || token.includes("...")) continue;
    if (/YYYY|MM-DD/.test(token)) continue; // date templates
    // Package scopes, CLI flags, absolute paths, and paths leaving the repo.
    if (/^[@\-/]/.test(token) || token.split("/").includes("..")) continue;
    // Build output and dependencies are absent from a fresh clone.
    if (token.split("/").some((part) => SKIP_DIRS.has(part))) continue;
    if (BARE_EXTENSION.test(token) || BRANCH_PREFIX.test(token)) continue;
    if (isSchemelessUrl(token)) continue;
    if (!token.includes("/")) {
      if (!KNOWN_EXTENSION.test(token) || FRAMEWORK_NAME.test(token)) continue;
    }
    candidates.add(token);
  }
  return candidates;
}

function isSchemelessUrl(token: string): boolean {
  const first = token.split("/")[0] ?? "";
  return token.includes("/") && SCHEMELESS_HOST.test(first);
}

async function isGithubSlug(
  candidate: string,
  searchRoots: string[],
): Promise<boolean> {
  const cleaned = candidate.replace(/\/$/, "");
  const parts = cleaned.split("/");
  if (parts.length !== 2) return false;
  const owner = parts[0] ?? "";
  const repo = parts[1] ?? "";
  if (!owner || !repo) return false;
  if (LOCAL_PATH_PREFIXES.has(owner.toLowerCase())) return false;
  if (await firstSegmentExists(searchRoots, owner)) return false;
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
    return false;
  }
  return REPO_DOT_SUFFIX.test(repo) || !KNOWN_EXTENSION.test(cleaned);
}

function isNegatedPathMention(content: string, candidate: string): boolean {
  const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mention = new RegExp("`" + escaped + "[.:;,!?]*`", "g");
  let found = false;
  for (const match of content.matchAll(mention)) {
    found = true;
    const clause = clauseAround(content, match.index ?? 0);
    if (!NEGATED_EXISTENCE.test(clause)) return false;
  }
  return found;
}

function clauseAround(content: string, index: number): string {
  const before = content.lastIndexOf("\n", index);
  const afterNl = content.indexOf("\n", index);
  const lineStart = before === -1 ? 0 : before + 1;
  const lineEnd = afterNl === -1 ? content.length : afterNl;
  const line = content.slice(lineStart, lineEnd);
  const localIndex = index - lineStart;
  const left = Math.max(
    line.lastIndexOf(". ", localIndex),
    line.lastIndexOf("; ", localIndex),
    line.lastIndexOf("! ", localIndex),
    line.lastIndexOf("? ", localIndex),
  );
  const rightCandidates = [". ", "; ", "! ", "? "]
    .map((sep) => line.indexOf(sep, localIndex))
    .filter((value) => value !== -1);
  const right = rightCandidates.length > 0 ? Math.min(...rightCandidates) : line.length;
  return line.slice(left === -1 ? 0 : left + 1, right).trim();
}

async function discoverLintRoots(root: string): Promise<LintRoots> {
  const patterns = await readWorkspacePatterns(root);
  const packageRoots =
    patterns.length > 0
      ? await expandWorkspaceGlobs(root, patterns)
      : await scanPackageRoots(root, DEFAULT_WORKSPACE_GLOBS, WORKSPACE_SCAN_DEPTH);
  return { root, packageRoots };
}

async function readWorkspacePatterns(root: string): Promise<string[]> {
  const patterns: string[] = [];
  const manifest = await readManifest(root);
  if (manifest?.workspaces) {
    patterns.push(...workspaceList(manifest.workspaces));
  }
  try {
    const yaml = await readFile(path.join(root, "pnpm-workspace.yaml"), "utf8");
    patterns.push(...parsePnpmWorkspacePackages(yaml));
  } catch {
    // No pnpm workspace file.
  }
  return [...new Set(patterns.map(normalizeWorkspacePattern).filter(Boolean))];
}

function workspaceList(workspaces: unknown): string[] {
  if (Array.isArray(workspaces)) {
    return workspaces.filter((item): item is string => typeof item === "string");
  }
  if (
    workspaces &&
    typeof workspaces === "object" &&
    Array.isArray((workspaces as { packages?: unknown }).packages)
  ) {
    return ((workspaces as { packages: unknown[] }).packages).filter(
      (item): item is string => typeof item === "string",
    );
  }
  return [];
}

function parsePnpmWorkspacePackages(yaml: string): string[] {
  const packages: string[] = [];
  let inPackages = false;
  for (const rawLine of yaml.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "");
    if (/^packages\s*:/.test(line)) {
      inPackages = true;
      continue;
    }
    if (!inPackages) continue;
    if (/^[A-Za-z0-9_-]+\s*:/.test(line)) break;
    const item = line.match(/^\s+-\s+(.+)$/);
    if (!item?.[1]) continue;
    packages.push(item[1].trim().replace(/^['"]|['"]$/g, ""));
  }
  return packages;
}

function normalizeWorkspacePattern(pattern: string): string {
  return normalizeRelative(pattern).replace(/\/+$/, "");
}

async function expandWorkspaceGlobs(
  root: string,
  patterns: string[],
): Promise<string[]> {
  const positives = patterns.filter((pattern) => !pattern.startsWith("!"));
  const negatives = patterns
    .filter((pattern) => pattern.startsWith("!"))
    .map((pattern) => pattern.slice(1));
  const found: string[] = [];
  await walkDirs(root, root, 0, 8, async (directory, relative) => {
    if (relative === "") return;
    if (!positives.some((pattern) => matchWorkspacePattern(relative, pattern))) {
      return;
    }
    if (negatives.some((pattern) => matchWorkspacePattern(relative, pattern))) {
      return;
    }
    if (await exists(path.join(directory, "package.json"))) {
      found.push(directory);
    }
  });
  return found;
}

async function scanPackageRoots(
  root: string,
  fallbackGlobs: string[],
  maxDepth: number,
): Promise<string[]> {
  const found: string[] = [];
  await walkDirs(root, root, 0, maxDepth, async (directory, relative) => {
    if (relative === "") return;
    const matchesFallback = fallbackGlobs.some((pattern) =>
      matchWorkspacePattern(relative, pattern),
    );
    const withinBound = relative.split("/").length <= maxDepth;
    if (!matchesFallback && !withinBound) return;
    if (await exists(path.join(directory, "package.json"))) {
      found.push(directory);
    }
  });
  return found;
}

function matchWorkspacePattern(relative: string, pattern: string): boolean {
  if (matchFilePattern(relative, pattern)) return true;
  if (!pattern.includes("*") && relative === pattern) return true;
  return false;
}

async function walkDirs(
  root: string,
  current: string,
  depth: number,
  maxDepth: number,
  visit: (directory: string, relative: string) => Promise<void>,
): Promise<void> {
  const relative = normalizeRelative(path.relative(root, current));
  await visit(current, relative === "." ? "" : relative);
  if (depth >= maxDepth) return;
  let entries;
  try {
    entries = await readdir(current, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue;
    await walkDirs(
      root,
      path.join(current, entry.name),
      depth + 1,
      maxDepth,
      visit,
    );
  }
}

async function readScripts(lintRoots: LintRoots): Promise<Set<string> | undefined> {
  const dirs = uniquePaths([lintRoots.root, ...lintRoots.packageRoots]);
  let sawScripts = false;
  const scripts = new Set<string>();
  for (const directory of dirs) {
    const manifest = await readManifest(directory);
    if (!manifest?.scripts) continue;
    sawScripts = true;
    for (const name of Object.keys(manifest.scripts)) scripts.add(name);
  }
  return sawScripts ? scripts : undefined;
}

async function readManifest(directory: string): Promise<PackageManifest | undefined> {
  try {
    return JSON.parse(
      await readFile(path.join(directory, "package.json"), "utf8"),
    ) as PackageManifest;
  } catch {
    return undefined;
  }
}

async function existsInRoots(roots: string[], candidate: string): Promise<boolean> {
  for (const root of roots) {
    if (await exists(path.resolve(root, candidate))) return true;
  }
  return false;
}

async function firstSegmentExists(
  roots: string[],
  first: string,
): Promise<boolean> {
  if (!first) return false;
  for (const root of roots) {
    if (await exists(path.resolve(root, first))) return true;
  }
  return false;
}

async function exists(target: string): Promise<boolean> {
  return stat(target).then(
    () => true,
    () => false,
  );
}

function uniquePaths(values: string[]): string[] {
  return [...new Set(values.map((value) => path.resolve(value)))];
}

async function fileNames(
  directory: string,
  names = new Set<string>(),
): Promise<Set<string>> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) names.add(entry.name);
    else if (!SKIP_DIRS.has(entry.name)) {
      await fileNames(path.join(directory, entry.name), names);
    }
  }
  return names;
}
