import { formatLearnedPrefix } from "./markdown.js";
import { formatSourceComment } from "./provenance.js";
import type { MemoryEntry } from "./schema.js";

export function formatEntryLine(
  entry: MemoryEntry,
  options: { entityPrefix?: boolean } = {},
): string {
  const entity =
    options.entityPrefix && entry.entity
      ? `[${entry.entity.kind}: ${entry.entity.name}] `
      : "";
  return `- ${formatLearnedPrefix(entry.learnedAt)}${entity}${entry.content}${formatSourceComment(entry.source)}`;
}
