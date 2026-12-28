import { dedupeKey, stableId } from "./ids.js";
import {
  SCHEMA_VERSION,
  cloneEntry,
  uniqueSorted,
  type DuplicateGroup,
  type MemoryDocument,
  type MemoryEntry,
  type MemorySource,
} from "./schema.js";

export interface NormalizeResult {
  document: MemoryDocument;
  duplicates: DuplicateGroup[];
}

export function createEntry(input: {
  category: MemoryEntry["category"];
  content: string;
  learnedAt?: string;
  source?: MemorySource;
  tags?: string[];
  entity?: MemoryEntry["entity"];
}): MemoryEntry {
  const content = input.content.replace(/\s+/g, " ").trim();
  const entry: MemoryEntry = {
    id: stableId(input.category, content, input.entity),
    category: input.category,
    content,
  };
  if (input.learnedAt) entry.learnedAt = input.learnedAt;
  if (input.source) entry.source = input.source;
  if (input.tags && input.tags.length > 0) entry.tags = uniqueSorted(input.tags);
  if (input.entity) entry.entity = input.entity;
  return entry;
}

export function normalizeDocument(document: MemoryDocument): NormalizeResult {
  const duplicates: DuplicateGroup[] = [];
  const kept = new Map<string, MemoryEntry>();
  const order: string[] = [];

  for (const raw of document.entries) {
    const entry = createEntry({
      category: raw.category,
      content: raw.content,
      learnedAt: raw.learnedAt,
      source: raw.source,
      tags: raw.tags,
      entity: raw.entity,
    });
    const key = dedupeKey(entry.category, entry.content, entry.entity);
    const existing = kept.get(key);
    if (!existing) {
      kept.set(key, entry);
      order.push(key);
      continue;
    }

    const merged = mergeEntries(existing, entry);
    kept.set(key, merged);
    const group = duplicates.find((item) => item.key === key);
    if (group) {
      group.ids.push(raw.id || entry.id);
    } else {
      duplicates.push({
        key,
        ids: [existing.id, raw.id || entry.id],
        keptId: merged.id,
      });
    }
  }

  const entries = order
    .map((key) => kept.get(key))
    .filter((entry): entry is MemoryEntry => entry !== undefined)
    .sort(compareEntries);

  return {
    document: { schemaVersion: SCHEMA_VERSION, entries },
    duplicates,
  };
}

function mergeEntries(left: MemoryEntry, right: MemoryEntry): MemoryEntry {
  const merged = cloneEntry(left);
  if (!merged.learnedAt && right.learnedAt) {
    merged.learnedAt = right.learnedAt;
  } else if (merged.learnedAt && right.learnedAt) {
    merged.learnedAt =
      merged.learnedAt <= right.learnedAt ? merged.learnedAt : right.learnedAt;
  }
  if (!merged.source && right.source) {
    merged.source = right.source;
  }
  const tags = uniqueSorted([...(merged.tags ?? []), ...(right.tags ?? [])]);
  if (tags.length > 0) merged.tags = tags;
  if (!merged.entity && right.entity) merged.entity = right.entity;
  return merged;
}

export function compareEntries(a: MemoryEntry, b: MemoryEntry): number {
  const category = a.category.localeCompare(b.category);
  if (category !== 0) return category;
  const entity = (a.entity?.name ?? "").localeCompare(b.entity?.name ?? "");
  if (entity !== 0) return entity;
  const date = (a.learnedAt ?? "9999-99-99").localeCompare(
    b.learnedAt ?? "9999-99-99",
  );
  if (date !== 0) return date;
  return a.content.localeCompare(b.content);
}

export function countByCategory(
  entries: MemoryEntry[],
): Record<MemoryEntry["category"], number> {
  return {
    profile: entries.filter((entry) => entry.category === "profile").length,
    behavior: entries.filter((entry) => entry.category === "behavior").length,
    world: entries.filter((entry) => entry.category === "world").length,
    workstream: entries.filter((entry) => entry.category === "workstream")
      .length,
    note: entries.filter((entry) => entry.category === "note").length,
  };
}
