import { dedupeKey } from "./ids.js";
import { documentOf, loadMemory, type LoadedMemory } from "./load.js";
import { compareEntries } from "./normalize.js";
import { jaccardSimilarity, topicKey } from "./similarity.js";
import type { MemoryDocument, MemoryEntry } from "./schema.js";

export interface DiffSide {
  adapter: string;
  path: string;
  total: number;
}

export interface DiffChange {
  topic: string;
  left: MemoryEntry;
  right: MemoryEntry;
  similarity: number;
}

export interface DiffResult {
  left: DiffSide;
  right: DiffSide;
  onlyLeft: MemoryEntry[];
  onlyRight: MemoryEntry[];
  shared: MemoryEntry[];
  changed: DiffChange[];
}

export interface DiffOptions {
  left: string;
  right: string;
  leftFrom?: string;
  rightFrom?: string;
}

export async function diffPaths(options: DiffOptions): Promise<DiffResult> {
  const left = await loadMemory(options.left, options.leftFrom, "--left-from");
  const right = await loadMemory(
    options.right,
    options.rightFrom,
    "--right-from",
  );
  return diffLoaded(left, right);
}

export function diffLoaded(left: LoadedMemory, right: LoadedMemory): DiffResult {
  const compared = diffDocuments(documentOf(left), documentOf(right));
  return {
    left: {
      adapter: left.adapter,
      path: left.path,
      total: left.normalized.document.entries.length,
    },
    right: {
      adapter: right.adapter,
      path: right.path,
      total: right.normalized.document.entries.length,
    },
    ...compared,
  };
}

export function diffDocuments(
  left: MemoryDocument,
  right: MemoryDocument,
): Omit<DiffResult, "left" | "right"> {
  const leftByKey = indexByDedupe(left.entries);
  const rightByKey = indexByDedupe(right.entries);

  const shared: MemoryEntry[] = [];
  const unmatchedLeft: MemoryEntry[] = [];
  const unmatchedRight: MemoryEntry[] = [];

  for (const [key, entry] of leftByKey) {
    if (rightByKey.has(key)) {
      shared.push(entry);
    } else {
      unmatchedLeft.push(entry);
    }
  }
  for (const [key, entry] of rightByKey) {
    if (!leftByKey.has(key)) unmatchedRight.push(entry);
  }

  const changed: DiffChange[] = [];
  const pairedLeft = new Set<string>();
  const pairedRight = new Set<string>();

  const leftTopics = groupByTopic(unmatchedLeft);
  const rightTopics = groupByTopic(unmatchedRight);

  for (const [topic, leftEntries] of leftTopics) {
    const rightEntries = rightTopics.get(topic);
    if (!rightEntries || rightEntries.length === 0) continue;
    const pairs = pairEntries(leftEntries, rightEntries);
    for (const pair of pairs) {
      changed.push({
        topic,
        left: pair.left,
        right: pair.right,
        similarity: pair.similarity,
      });
      pairedLeft.add(pair.left.id);
      pairedRight.add(pair.right.id);
    }
  }

  const onlyLeft = unmatchedLeft
    .filter((entry) => !pairedLeft.has(entry.id))
    .sort(compareEntries);
  const onlyRight = unmatchedRight
    .filter((entry) => !pairedRight.has(entry.id))
    .sort(compareEntries);

  shared.sort(compareEntries);
  changed.sort((a, b) => {
    const topic = a.topic.localeCompare(b.topic);
    if (topic !== 0) return topic;
    return compareEntries(a.left, b.left);
  });

  return { onlyLeft, onlyRight, shared, changed };
}

export function formatDiff(result: DiffResult): string {
  const lines = [
    `Diff ${result.left.path} (${result.left.adapter}, ${result.left.total} entries) → ${result.right.path} (${result.right.adapter}, ${result.right.total} entries)`,
    `Only in left: ${result.onlyLeft.length}`,
    `Only in right: ${result.onlyRight.length}`,
    `Shared: ${result.shared.length}`,
    `Changed: ${result.changed.length}`,
  ];

  appendSection(lines, "Only in left", result.onlyLeft);
  appendSection(lines, "Only in right", result.onlyRight);
  appendSection(lines, "Shared", result.shared);

  if (result.changed.length > 0) {
    lines.push("", "Changed:");
    for (const change of result.changed) {
      lines.push(`  ~ ${formatTopic(change.topic)}`);
      lines.push(`    left:  ${formatEntry(change.left)}`);
      lines.push(`    right: ${formatEntry(change.right)}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

function appendSection(
  lines: string[],
  title: string,
  entries: MemoryEntry[],
): void {
  if (entries.length === 0) return;
  lines.push("", `${title}:`);
  for (const entry of entries) {
    lines.push(`  - ${formatEntry(entry)}`);
  }
}

function formatEntry(entry: MemoryEntry): string {
  const date = entry.learnedAt ? `(learned ${entry.learnedAt}) ` : "";
  const entity = entry.entity
    ? `[${entry.entity.kind}: ${entry.entity.name}] `
    : "";
  return `${entry.category}: ${date}${entity}${entry.content}`;
}

function formatTopic(topic: string): string {
  const [category, entity] = topic.split("|");
  if (!entity || entity === ":") return category ?? topic;
  const [kind, name] = entity.split(":");
  if (!kind || !name) return `${category} ${entity}`;
  return `${category} / ${kind}: ${name}`;
}

function indexByDedupe(entries: MemoryEntry[]): Map<string, MemoryEntry> {
  const map = new Map<string, MemoryEntry>();
  for (const entry of entries) {
    const key = dedupeKey(entry.category, entry.content, entry.entity);
    if (!map.has(key)) map.set(key, entry);
  }
  return map;
}

function groupByTopic(entries: MemoryEntry[]): Map<string, MemoryEntry[]> {
  const map = new Map<string, MemoryEntry[]>();
  for (const entry of entries) {
    const key = topicKey(
      entry.category,
      entry.entity?.kind,
      entry.entity?.name,
    );
    const list = map.get(key) ?? [];
    list.push(entry);
    map.set(key, list);
  }
  return map;
}

function pairEntries(
  leftEntries: MemoryEntry[],
  rightEntries: MemoryEntry[],
): Array<{ left: MemoryEntry; right: MemoryEntry; similarity: number }> {
  const candidates: Array<{
    left: MemoryEntry;
    right: MemoryEntry;
    similarity: number;
  }> = [];
  for (const left of leftEntries) {
    for (const right of rightEntries) {
      const similarity = jaccardSimilarity(left.content, right.content);
      const sameTopicWithoutEntity = !left.entity && !right.entity;
      const threshold = sameTopicWithoutEntity ? 0.5 : 0.28;
      if (similarity >= threshold) {
        candidates.push({ left, right, similarity });
      }
    }
  }
  candidates.sort((a, b) => b.similarity - a.similarity);

  const usedLeft = new Set<string>();
  const usedRight = new Set<string>();
  const pairs: Array<{
    left: MemoryEntry;
    right: MemoryEntry;
    similarity: number;
  }> = [];
  for (const candidate of candidates) {
    if (usedLeft.has(candidate.left.id) || usedRight.has(candidate.right.id)) {
      continue;
    }
    usedLeft.add(candidate.left.id);
    usedRight.add(candidate.right.id);
    pairs.push(candidate);
  }

  if (!leftEntries[0]?.entity && !rightEntries[0]?.entity) {
    return pairs;
  }

  // Same named entity: leftover facts still belong to that topic, so pair
  // remaining entries by original order when both sides still have leftovers.
  const leftoverLeft = leftEntries.filter((entry) => !usedLeft.has(entry.id));
  const leftoverRight = rightEntries.filter((entry) => !usedRight.has(entry.id));
  const leftoverCount = Math.min(leftoverLeft.length, leftoverRight.length);
  for (let i = 0; i < leftoverCount; i += 1) {
    const left = leftoverLeft[i];
    const right = leftoverRight[i];
    if (!left || !right) continue;
    pairs.push({
      left,
      right,
      similarity: jaccardSimilarity(left.content, right.content),
    });
  }
  return pairs;
}
