import { loadMemory } from "./load.js";
import { countByCategory } from "./normalize.js";
import type { MemoryDocument } from "./schema.js";

export interface InspectResult {
  adapter: string;
  path: string;
  files: string[];
  document: MemoryDocument;
  counts: ReturnType<typeof countByCategory>;
  dated: number;
  duplicates: number;
  total: number;
}

export async function inspectPath(
  inputPath: string,
  from?: string,
): Promise<InspectResult> {
  const loaded = await loadMemory(inputPath, from);
  const entries = loaded.normalized.document.entries;
  return {
    adapter: loaded.adapter,
    path: inputPath,
    files: loaded.files,
    document: loaded.normalized.document,
    counts: countByCategory(entries),
    dated: entries.filter((entry) => entry.learnedAt).length,
    duplicates: loaded.normalized.duplicates.reduce(
      (sum, group) => sum + Math.max(0, group.ids.length - 1),
      0,
    ),
    total: entries.length,
  };
}

export function formatInspect(result: InspectResult): string {
  const lines = [
    `Adapter: ${result.adapter}`,
    `Path: ${result.path}`,
    `Files: ${result.files.join(", ") || "(none)"}`,
    `Entries: ${result.total}`,
    `Dated entries: ${result.dated}`,
    `Duplicates removed: ${result.duplicates}`,
    "By category:",
    `  profile: ${result.counts.profile}`,
    `  behavior: ${result.counts.behavior}`,
    `  world: ${result.counts.world}`,
    `  workstream: ${result.counts.workstream}`,
    `  note: ${result.counts.note}`,
  ];
  return `${lines.join("\n")}\n`;
}
