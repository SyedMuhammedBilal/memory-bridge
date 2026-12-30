import type { MemoryAdapter } from "../adapter.js";
import { extractLearnedDate, isoDateFromUnknown } from "../markdown.js";
import { createEntry } from "../normalize.js";
import { basenamePosix, matchesAnyPattern } from "../paths.js";
import { documentFromEntries } from "../parse-helpers.js";
import { extractEntityPrefix } from "../provenance.js";
import {
  SCHEMA_VERSION,
  isMemoryCategory,
  type MemoryCategory,
  type MemoryEntry,
  type MemorySource,
} from "../schema.js";

const FILE_PATTERNS = [
  "*.json",
  "**/*.json",
  "memories.json",
  "mem0.json",
  "memory.json",
];

interface Mem0Memory {
  id?: unknown;
  memory?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  metadata?: unknown;
  categories?: unknown;
  user_id?: unknown;
  hash?: unknown;
}

export const mem0Adapter: MemoryAdapter = {
  name: "mem0",
  displayName: "Mem0",
  description:
    "Mem0 JSON memory exports with memories[].memory, created_at, metadata, categories, and user_id.",
  filePatterns: FILE_PATTERNS,

  detect(context) {
    const matches = context.files.filter((file) => {
      if (!matchesAnyPattern(file.relativePath, FILE_PATTERNS)) return false;
      return looksLikeMem0(file.content);
    });
    if (matches.length === 0) return undefined;
    return {
      adapter: "mem0",
      confidence: 0.98,
      files: matches.map((file) => file.relativePath),
      reason: "Found Mem0 JSON memory export.",
    };
  },

  parse(context) {
    const file =
      context.files.find((item) => looksLikeMem0(item.content)) ??
      context.files.find((item) =>
        basenamePosix(item.relativePath).toLowerCase().endsWith(".json"),
      );
    if (!file) {
      throw new Error("No Mem0 JSON memory export found.");
    }
    const memories = readMemories(file.content, file.relativePath);
    const entries: MemoryEntry[] = [];
    for (const [index, item] of memories.entries()) {
      const parsed = parseMemory(item, file.relativePath, index);
      if (parsed) entries.push(parsed);
    }
    return documentFromEntries(entries);
  },

  render(document) {
    return {
      files: [
        {
          relativePath: "memories.json",
          content: renderMem0Json(document.entries),
        },
      ],
    };
  },
};

export function looksLikeMem0(content: string): boolean {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (isCanonicalDocument(parsed)) return false;
    const memories = memoriesFromParsed(parsed);
    if (!memories) return false;
    if (memories.length === 0) return Array.isArray(parsed) || hasMemoriesKey(parsed);
    return memories.some((item) => isMem0Memory(item));
  } catch {
    return false;
  }
}

export function renderMem0Json(entries: MemoryEntry[]): string {
  const memories = entries.map((entry, index) => renderMemory(entry, index));
  return `${JSON.stringify({ memories }, null, 2)}\n`;
}

function isCanonicalDocument(value: unknown): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as { schemaVersion?: unknown; entries?: unknown };
  return record.schemaVersion === SCHEMA_VERSION && Array.isArray(record.entries);
}

function hasMemoriesKey(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Array.isArray((value as { memories?: unknown }).memories)
  );
}

function memoriesFromParsed(value: unknown): Mem0Memory[] | undefined {
  if (Array.isArray(value)) return value as Mem0Memory[];
  if (hasMemoriesKey(value)) {
    return (value as { memories: Mem0Memory[] }).memories;
  }
  return undefined;
}

function isMem0Memory(value: unknown): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return typeof (value as Mem0Memory).memory === "string";
}

function readMemories(content: string, relativePath: string): Mem0Memory[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON in ${relativePath}: ${message}`);
  }
  if (isCanonicalDocument(parsed)) {
    throw new Error(
      `${relativePath} is canonical memory-bridge JSON, not a Mem0 export.`,
    );
  }
  const memories = memoriesFromParsed(parsed);
  if (!memories) {
    throw new Error(
      `${relativePath} is not a Mem0 export ({ memories: [...] } or an array of memory objects).`,
    );
  }
  return memories;
}

function parseMemory(
  item: Mem0Memory,
  path: string,
  index: number,
): MemoryEntry | undefined {
  if (typeof item.memory !== "string" || item.memory.trim() === "") {
    return undefined;
  }
  const metadata = asRecord(item.metadata);
  const restored = sourceFromMetadata(metadata);
  const source: MemorySource = restored ?? {
    adapter: "mem0",
    path,
    section: `memories[${index}]`,
  };
  const dated = extractLearnedDate(item.memory);
  const extracted = extractEntityPrefix(dated.content);
  const tags = mem0Tags(item, metadata);
  return createEntry({
    category: categoryFromMem0(item, metadata),
    content: extracted.content,
    learnedAt:
      isoDateFromUnknown(item.created_at) ??
      isoDateFromUnknown(item.updated_at) ??
      dated.learnedAt,
    source,
    tags,
    entity: extracted.entity ?? entityFromMetadata(metadata),
  });
}

function categoryFromMem0(
  item: Mem0Memory,
  metadata: Record<string, unknown> | undefined,
): MemoryCategory {
  const fromList = categoriesOf(item.categories);
  for (const value of fromList) {
    if (isMemoryCategory(value)) return value;
  }
  const fromMeta = metadata?.category;
  if (isMemoryCategory(fromMeta)) return fromMeta;
  for (const value of fromList) {
    const mapped = mapCategoryAlias(value);
    if (mapped) return mapped;
  }
  return "note";
}

function mapCategoryAlias(value: string): MemoryCategory | undefined {
  const key = value.trim().toLowerCase();
  if (/(profile|preference|user)/.test(key)) return "profile";
  if (/(behavior|behaviour|rule|instruction)/.test(key)) return "behavior";
  if (/(world|project|people|context)/.test(key)) return "world";
  if (/(workstream|status|todo|work)/.test(key)) return "workstream";
  if (/(note|memory)/.test(key)) return "note";
  return undefined;
}

function categoriesOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string" && value.trim() !== "") return [value.trim()];
  return [];
}

function mem0Tags(
  item: Mem0Memory,
  metadata: Record<string, unknown> | undefined,
): string[] {
  const tags: string[] = [];
  if (typeof item.id === "string" && item.id.trim() !== "") {
    tags.push(`mem0:id:${item.id.trim()}`);
  }
  if (typeof item.user_id === "string" && item.user_id.trim() !== "") {
    tags.push(`mem0:user_id:${item.user_id.trim()}`);
  }
  for (const category of categoriesOf(item.categories)) {
    tags.push(`mem0:category:${category}`);
  }
  if (!metadata) return tags;
  for (const [key, value] of Object.entries(metadata)) {
    if (key === "memoryBridgeSource") continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      tags.push(`mem0:meta:${key}:${String(value)}`);
    }
  }
  if (Array.isArray(metadata.tags)) {
    for (const tag of metadata.tags) {
      if (typeof tag === "string" && tag.trim() !== "") {
        tags.push(`mem0:tag:${tag.trim()}`);
      }
    }
  }
  return tags;
}

function sourceFromMetadata(
  metadata: Record<string, unknown> | undefined,
): MemorySource | undefined {
  const raw = metadata?.memoryBridgeSource;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.adapter !== "string" || record.adapter.trim() === "") {
    return undefined;
  }
  if (typeof record.path !== "string" || record.path.trim() === "") {
    return undefined;
  }
  const source: MemorySource = {
    adapter: record.adapter.trim(),
    path: record.path.trim(),
  };
  if (typeof record.section === "string" && record.section.trim() !== "") {
    source.section = record.section.trim();
  }
  return source;
}

function entityFromMetadata(
  metadata: Record<string, unknown> | undefined,
): MemoryEntry["entity"] {
  if (!metadata) return undefined;
  const kind = metadata.entityKind ?? metadata.entity_kind;
  const name = metadata.entityName ?? metadata.entity_name;
  if (typeof kind === "string" && typeof name === "string") {
    if (kind.trim() !== "" && name.trim() !== "") {
      return { kind: kind.trim(), name: name.trim() };
    }
  }
  return undefined;
}

function renderMemory(entry: MemoryEntry, index: number): Record<string, unknown> {
  const metadata: Record<string, unknown> = {};
  const originalCategories = (entry.tags ?? [])
    .filter((tag) => tag.startsWith("mem0:category:"))
    .map((tag) => tag.slice("mem0:category:".length));
  const extraTags = (entry.tags ?? [])
    .filter((tag) => tag.startsWith("mem0:tag:"))
    .map((tag) => tag.slice("mem0:tag:".length));
  for (const tag of entry.tags ?? []) {
    if (!tag.startsWith("mem0:meta:")) continue;
    const rest = tag.slice("mem0:meta:".length);
    const split = rest.indexOf(":");
    if (split === -1) continue;
    metadata[rest.slice(0, split)] = rest.slice(split + 1);
  }
  if (extraTags.length > 0) metadata.tags = extraTags;
  if (entry.entity) {
    metadata.entityKind = entry.entity.kind;
    metadata.entityName = entry.entity.name;
  }
  if (entry.source) {
    metadata.memoryBridgeSource = {
      adapter: entry.source.adapter,
      path: entry.source.path,
      ...(entry.source.section ? { section: entry.source.section } : {}),
    };
  }

  const memory: Record<string, unknown> = {
    id: idTag(entry) ?? entry.id ?? `mem0_${index + 1}`,
    memory: entry.content,
    categories: originalCategories.length > 0 ? originalCategories : [entry.category],
    metadata,
  };
  const userId = userIdTag(entry);
  if (userId) memory.user_id = userId;
  if (entry.learnedAt) {
    memory.created_at = `${entry.learnedAt}T00:00:00.000Z`;
  }
  return memory;
}

function idTag(entry: MemoryEntry): string | undefined {
  const tag = (entry.tags ?? []).find((item) => item.startsWith("mem0:id:"));
  return tag?.slice("mem0:id:".length);
}

function userIdTag(entry: MemoryEntry): string | undefined {
  const tag = (entry.tags ?? []).find((item) => item.startsWith("mem0:user_id:"));
  return tag?.slice("mem0:user_id:".length);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}
