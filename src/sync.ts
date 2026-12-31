import { stat } from "node:fs/promises";
import path from "node:path";
import type { RenderedFile } from "./adapter.js";
import { dedupeKey } from "./ids.js";
import { pathExists } from "./io.js";
import { entryContradictionReason } from "./lint.js";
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
  failOnConflict?: boolean;
}

export interface SyncConflictSide {
  id: string;
  content: string;
  path: string;
  section?: string;
}

export interface SyncConflict {
  reason: string;
  source: SyncConflictSide;
  target: SyncConflictSide;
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
  conflicts?: SyncConflict[];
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
  const sourceDocument = documentOf(source);
  const targetDocument = documentOf(target);
  const merged = mergeDocuments(sourceDocument, targetDocument, strategy);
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

  const result: SyncResult = {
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

  if (options.failOnConflict) {
    result.conflicts = findSyncConflicts(sourceDocument, targetDocument, {
      sourcePath: source.path,
      targetPath: target.path,
      sourceIsFile: await pathIsFile(source.path),
      targetIsFile: targetExists ? await pathIsFile(target.path) : false,
    });
  }

  return result;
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

export function findSyncConflicts(
  source: MemoryDocument,
  target: MemoryDocument,
  roots: {
    sourcePath: string;
    targetPath: string;
    sourceIsFile?: boolean;
    targetIsFile?: boolean;
  },
): SyncConflict[] {
  const conflicts: SyncConflict[] = [];
  const seen = new Set<string>();

  const similar = findConflicts(source.entries, target.entries);
  for (const pair of similar) {
    const contradiction = entryContradictionReason(pair.preferred, pair.other);
    addConflict(
      conflicts,
      seen,
      pair.preferred,
      pair.other,
      contradiction ?? "edited or similar rule on the same topic",
      roots,
    );
  }

  for (const left of source.entries) {
    for (const right of target.entries) {
      if (
        dedupeKey(left.category, left.content, left.entity) ===
        dedupeKey(right.category, right.content, right.entity)
      ) {
        continue;
      }
      const reason = entryContradictionReason(left, right);
      if (!reason) continue;
      addConflict(conflicts, seen, left, right, reason, roots);
    }
  }

  return conflicts;
}

export function formatSyncConflicts(result: SyncResult): string {
  const conflicts = result.conflicts ?? [];
  const lines = [
    `Sync ${result.source.path} (${result.source.adapter}) → ${result.target.path} (${result.to})`,
    `Strategy: ${result.strategy}`,
    `Conflicts: ${conflicts.length}`,
    "Refusing to write because --fail-on-conflict found conflicting rules.",
    "Review each pair, resolve the conflict, then re-run sync.",
    "",
  ];
  conflicts.forEach((conflict, index) => {
    lines.push(`Conflict ${index + 1}: ${conflict.reason}`);
    lines.push(`  source: ${formatConflictSide(conflict.source)}`);
    lines.push(`    ${conflict.source.content}`);
    lines.push(`  target: ${formatConflictSide(conflict.target)}`);
    lines.push(`    ${conflict.target.content}`);
    if (index < conflicts.length - 1) lines.push("");
  });
  return `${lines.join("\n")}\n`;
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

async function pathIsFile(targetPath: string): Promise<boolean> {
  try {
    return (await stat(targetPath)).isFile();
  } catch {
    return false;
  }
}

function addConflict(
  conflicts: SyncConflict[],
  seen: Set<string>,
  source: MemoryEntry,
  target: MemoryEntry,
  reason: string,
  roots: {
    sourcePath: string;
    targetPath: string;
    sourceIsFile?: boolean;
    targetIsFile?: boolean;
  },
): void {
  const key = `${source.id}|${target.id}`;
  if (seen.has(key)) return;
  seen.add(key);
  conflicts.push({
    reason,
    source: conflictSide(source, roots.sourcePath, roots.sourceIsFile === true),
    target: conflictSide(target, roots.targetPath, roots.targetIsFile === true),
  });
}

function conflictSide(
  entry: MemoryEntry,
  root: string,
  rootIsFile: boolean,
): SyncConflictSide {
  const relative = entry.source?.path;
  const filePath = relative
    ? rootIsFile
      ? root
      : path.join(root, relative)
    : root;
  const side: SyncConflictSide = {
    id: entry.id,
    content: entry.content,
    path: filePath,
  };
  if (entry.source?.section) side.section = entry.source.section;
  return side;
}

function formatConflictSide(side: SyncConflictSide): string {
  return side.section ? `${side.path} # ${side.section}` : side.path;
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
