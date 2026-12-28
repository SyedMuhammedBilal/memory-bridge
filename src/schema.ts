export const SCHEMA_VERSION = "1.0" as const;

export const MEMORY_CATEGORIES = [
  "profile",
  "behavior",
  "world",
  "workstream",
  "note",
] as const;

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export interface MemorySource {
  adapter: string;
  path: string;
  section?: string;
}

export interface MemoryEntity {
  kind: string;
  name: string;
}

export interface MemoryEntry {
  id: string;
  category: MemoryCategory;
  content: string;
  learnedAt?: string;
  source?: MemorySource;
  tags?: string[];
  entity?: MemoryEntity;
}

export interface MemoryDocument {
  schemaVersion: typeof SCHEMA_VERSION;
  entries: MemoryEntry[];
}

export interface DuplicateGroup {
  key: string;
  ids: string[];
  keptId: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isMemoryCategory(value: unknown): value is MemoryCategory {
  return (
    typeof value === "string" &&
    (MEMORY_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function emptyDocument(): MemoryDocument {
  return { schemaVersion: SCHEMA_VERSION, entries: [] };
}

export function assertMemoryDocument(value: unknown): MemoryDocument {
  if (value === null || typeof value !== "object") {
    throw new Error("Canonical memory document must be a JSON object.");
  }
  const record = value as Record<string, unknown>;
  if (record.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(
      `Unsupported schemaVersion ${JSON.stringify(record.schemaVersion)}; expected "${SCHEMA_VERSION}".`,
    );
  }
  if (!Array.isArray(record.entries)) {
    throw new Error("Canonical memory document must include an entries array.");
  }
  const entries = record.entries.map((entry, index) =>
    assertMemoryEntry(entry, index),
  );
  return { schemaVersion: SCHEMA_VERSION, entries };
}

export function assertMemoryEntry(value: unknown, index: number): MemoryEntry {
  if (value === null || typeof value !== "object") {
    throw new Error(`Entry ${index} must be an object.`);
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.trim() === "") {
    throw new Error(`Entry ${index} is missing a non-empty id.`);
  }
  if (!isMemoryCategory(record.category)) {
    throw new Error(
      `Entry ${index} has invalid category ${JSON.stringify(record.category)}.`,
    );
  }
  if (typeof record.content !== "string" || record.content.trim() === "") {
    throw new Error(`Entry ${index} is missing content.`);
  }

  const entry: MemoryEntry = {
    id: record.id,
    category: record.category,
    content: record.content,
  };

  if (record.learnedAt !== undefined) {
    if (!isIsoDate(record.learnedAt)) {
      throw new Error(
        `Entry ${index} has invalid learnedAt ${JSON.stringify(record.learnedAt)}; expected YYYY-MM-DD.`,
      );
    }
    entry.learnedAt = record.learnedAt;
  }

  if (record.source !== undefined) {
    entry.source = assertSource(record.source, index);
  }

  if (record.tags !== undefined) {
    if (
      !Array.isArray(record.tags) ||
      record.tags.some((tag) => typeof tag !== "string")
    ) {
      throw new Error(`Entry ${index} tags must be an array of strings.`);
    }
    entry.tags = uniqueSorted(record.tags as string[]);
  }

  if (record.entity !== undefined) {
    entry.entity = assertEntity(record.entity, index);
  }

  return entry;
}

function assertSource(value: unknown, index: number): MemorySource {
  if (value === null || typeof value !== "object") {
    throw new Error(`Entry ${index} source must be an object.`);
  }
  const record = value as Record<string, unknown>;
  if (typeof record.adapter !== "string" || record.adapter.trim() === "") {
    throw new Error(`Entry ${index} source.adapter is required.`);
  }
  if (typeof record.path !== "string" || record.path.trim() === "") {
    throw new Error(`Entry ${index} source.path is required.`);
  }
  const source: MemorySource = {
    adapter: record.adapter,
    path: record.path,
  };
  if (record.section !== undefined) {
    if (typeof record.section !== "string") {
      throw new Error(`Entry ${index} source.section must be a string.`);
    }
    source.section = record.section;
  }
  return source;
}

function assertEntity(value: unknown, index: number): MemoryEntity {
  if (value === null || typeof value !== "object") {
    throw new Error(`Entry ${index} entity must be an object.`);
  }
  const record = value as Record<string, unknown>;
  if (typeof record.kind !== "string" || record.kind.trim() === "") {
    throw new Error(`Entry ${index} entity.kind is required.`);
  }
  if (typeof record.name !== "string" || record.name.trim() === "") {
    throw new Error(`Entry ${index} entity.name is required.`);
  }
  return { kind: record.kind.trim(), name: record.name.trim() };
}

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b),
  );
}

export function cloneEntry(entry: MemoryEntry): MemoryEntry {
  const cloned: MemoryEntry = {
    id: entry.id,
    category: entry.category,
    content: entry.content,
  };
  if (entry.learnedAt !== undefined) cloned.learnedAt = entry.learnedAt;
  if (entry.source !== undefined) {
    cloned.source = { ...entry.source };
  }
  if (entry.tags !== undefined) cloned.tags = [...entry.tags];
  if (entry.entity !== undefined) cloned.entity = { ...entry.entity };
  return cloned;
}
