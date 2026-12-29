import { stat } from "node:fs/promises";
import path from "node:path";
import type { RenderedFile } from "./adapter.js";
import { dedupeKey } from "./ids.js";
import { pathExists } from "./io.js";
import { documentOf, loadMemory } from "./load.js";
import { normalizeDocument } from "./normalize.js";
import { getAdapter } from "./registry.js";
import {
  SCHEMA_VERSION,
  type MemoryDocument,
  type MemoryEntry,
} from "./schema.js";
import { jaccardSimilarity, topicKey } from "./similarity.js";

export const SYNC_STRATEGIES = [
  "merge",
  "prefer-source",
  "prefer-target",
] as const;

export type SyncStrategy = (typeof SYNC_STRATEGIES)[number];

export interface SyncOptions {
  source: string;
  target: string;
  from?: string;
  to?: string;
  strategy?: SyncStrategy;
}

export interface SyncResult {
  source: { adapter: string; path: string; total: number };
  target: { adapter: string; path: string; total: number };
  to: string;
  strategy: SyncStrategy;
  document: MemoryDocument;
  files: RenderedFile[];
  addedFromSource: number;
  keptFromTarget: number;
  conflictsResolved: number;
  duplicatesRemoved: number;
}

export function isSyncStrategy(value: string): value is SyncStrategy {
  return (SYNC_STRATEGIES as readonly string[]).includes(value);
}

export async function syncMemory(options: SyncOptions): Promise<SyncResult> {
  const strategy = options.strategy ?? "merge";
  const source = await loadMemory(options.source, options.from, "--from");
  const targetExists = await pathExists(options.target);
  const target = targetExists
    ? await loadMemory(options.target, options.to, "--to")
    : emptyTarget(options.target, options.to);

  const toName = options.to ?? target.adapter;
  const to = getAdapter(toName);
  const merged = mergeDocuments(
    documentOf(source),
    documentOf(target),
    strategy,
  );
  const rendered = to.render(merged.document);

  const sourceKeys = new Set(
    source.normalized.document.entries.map((entry) =>
      dedupeKey(entry.category, entry.content, entry.entity),
    ),
  );
  const targetKeys = new Set(
    target.normalized.document.entries.map((entry) =>
      dedupeKey(entry.category, entry.content, entry.entity),
    ),
  );
  const resultKeys = new Set(
    merged.document.entries.map((entry) =>
      dedupeKey(entry.category, entry.content, entry.entity),
    ),
  );

  let addedFromSource = 0;
  for (const key of sourceKeys) {
    if (!targetKeys.has(key) && resultKeys.has(key)) addedFromSource += 1;
  }
  let keptFromTarget = 0;
  for (const key of targetKeys) {
    if (resultKeys.has(key)) keptFromTarget += 1;
  }

  return {
    source: {
      adapter: source.adapter,
      path: source.path,
      total: source.normalized.document.entries.length,
    },
    target: {
      adapter: target.adapter,
      path: target.path,
      total: target.normalized.document.entries.length,
    },
    to: to.name,
    strategy,
    document: merged.document,
    files: rendered.files,
    addedFromSource,
    keptFromTarget,
    conflictsResolved: merged.conflictsResolved,
    duplicatesRemoved: merged.duplicatesRemoved,
  };
}

export function mergeDocuments(
  source: MemoryDocument,
  target: MemoryDocument,
  strategy: SyncStrategy,
): {
  document: MemoryDocument;
  conflictsResolved: number;
  duplicatesRemoved: number;
} {
  if (strategy === "merge") {
    const normalized = normalizeDocument({
      schemaVersion: SCHEMA_VERSION,
      entries: [...source.entries, ...target.entries],
    });
    return {
      document: normalized.document,
      conflictsResolved: 0,
      duplicatesRemoved: countDuplicates(normalized.duplicates),
    };
  }

  const preferred = strategy === "prefer-source" ? source : target;
  const other = strategy === "prefer-source" ? target : source;
  const conflicts = findConflicts(preferred.entries, other.entries);
  const dropped = new Set(conflicts.map((pair) => pair.other.id));
  const keptOther = other.entries.filter((entry) => !dropped.has(entry.id));
  const combined =
    strategy === "prefer-source"
      ? [...preferred.entries, ...keptOther]
      : [...keptOther, ...preferred.entries];
  const normalized = normalizeDocument({
    schemaVersion: SCHEMA_VERSION,
    entries: combined,
  });
  return {
    document: normalized.document,
    conflictsResolved: conflicts.length,
    duplicatesRemoved: countDuplicates(normalized.duplicates),
  };
}

export function formatSync(result: SyncResult, dryRun: boolean): string {
  const lines = [
    `Sync ${result.source.path} (${result.source.adapter}) → ${result.target.path} (${result.to})`,
    `Strategy: ${result.strategy}`,
    `Source entries: ${result.source.total}`,
    `Target entries: ${result.target.total}`,
    `Result entries: ${result.document.entries.length}`,
    `Added from source: ${result.addedFromSource}`,
    `Kept from target: ${result.keptFromTarget}`,
    `Conflicts resolved: ${result.conflictsResolved}`,
    `Duplicates removed: ${result.duplicatesRemoved}`,
  ];
  if (dryRun) lines.push("Dry run: no files written.");
  return `${lines.join("\n")}\n`;
}

export async function targetHasExistingFiles(
  targetPath: string,
  files: RenderedFile[],
): Promise<boolean> {
  if (!(await pathExists(targetPath))) return false;
  const info = await stat(targetPath);
  if (info.isFile()) return true;
  for (const file of files) {
    if (await pathExists(path.join(targetPath, file.relativePath))) return true;
  }
  return false;
}

function emptyTarget(targetPath: string, to?: string) {
  if (!to) {
    throw new Error(
      `Target path ${targetPath} does not exist. Pass --to <adapter> to create it.`,
    );
  }
  getAdapter(to);
  return {
    adapter: to,
    path: targetPath,
    files: [] as string[],
    raw: { schemaVersion: SCHEMA_VERSION, entries: [] as MemoryEntry[] },
    normalized: {
      document: { schemaVersion: SCHEMA_VERSION, entries: [] as MemoryEntry[] },
      duplicates: [],
    },
  };
}

function findConflicts(
  preferred: MemoryEntry[],
  other: MemoryEntry[],
): Array<{ preferred: MemoryEntry; other: MemoryEntry }> {
  const preferredKeys = new Set(
    preferred.map((entry) =>
      dedupeKey(entry.category, entry.content, entry.entity),
    ),
  );
  const otherKeys = new Set(
    other.map((entry) => dedupeKey(entry.category, entry.content, entry.entity)),
  );

  const unmatchedPreferred = preferred.filter(
    (entry) =>
      !otherKeys.has(dedupeKey(entry.category, entry.content, entry.entity)),
  );
  const unmatchedOther = other.filter(
    (entry) =>
      !preferredKeys.has(dedupeKey(entry.category, entry.content, entry.entity)),
  );

  const pairs: Array<{ preferred: MemoryEntry; other: MemoryEntry }> = [];
  const usedOther = new Set<string>();

  for (const left of unmatchedPreferred) {
    let best: { entry: MemoryEntry; score: number } | undefined;
    for (const right of unmatchedOther) {
      if (usedOther.has(right.id)) continue;
      if (
        topicKey(left.category, left.entity?.kind, left.entity?.name) !==
        topicKey(right.category, right.entity?.kind, right.entity?.name)
      ) {
        continue;
      }
      const score = jaccardSimilarity(left.content, right.content);
      const threshold = left.entity || right.entity ? 0.28 : 0.55;
      if (score < threshold) continue;
      if (!best || score > best.score) best = { entry: right, score };
    }
    if (best) {
      usedOther.add(best.entry.id);
      pairs.push({ preferred: left, other: best.entry });
    }
  }
  return pairs;
}

function countDuplicates(
  groups: Array<{ ids: string[] }>,
): number {
  return groups.reduce(
    (sum, group) => sum + Math.max(0, group.ids.length - 1),
    0,
  );
}
