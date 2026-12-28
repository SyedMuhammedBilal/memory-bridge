import { createHash } from "node:crypto";
import type { MemoryCategory, MemoryEntity } from "./schema.js";

export function normalizeContent(content: string): string {
  return content.replace(/\s+/g, " ").trim().toLowerCase();
}

export function entityKey(entity: MemoryEntity | undefined): string {
  if (!entity) return "";
  return `${entity.kind.trim().toLowerCase()}:${entity.name.trim().toLowerCase()}`;
}

export function dedupeKey(
  category: MemoryCategory,
  content: string,
  entity?: MemoryEntity,
): string {
  return `${category}|${entityKey(entity)}|${normalizeContent(content)}`;
}

export function stableId(
  category: MemoryCategory,
  content: string,
  entity?: MemoryEntity,
): string {
  const digest = createHash("sha256")
    .update(dedupeKey(category, content, entity))
    .digest("hex")
    .slice(0, 12);
  return `mb_${digest}`;
}
