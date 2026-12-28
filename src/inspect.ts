import { collectInput } from "./collect.js";
import { detectContext, pickAdapter } from "./detect.js";
import { countByCategory, normalizeDocument } from "./normalize.js";
import { getAdapter } from "./registry.js";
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
  const context = await collectInput(inputPath);
  const adapterName = from ?? pickAdapter(detectContext(context)).adapter;
  const adapter = getAdapter(adapterName);
  const parsed = adapter.parse(context);
  const normalized = normalizeDocument(parsed);
  const entries = normalized.document.entries;
  return {
    adapter: adapter.name,
    path: inputPath,
    files: adapter.detect(context)?.files ?? context.files.map((file) => file.relativePath),
    document: normalized.document,
    counts: countByCategory(entries),
    dated: entries.filter((entry) => entry.learnedAt).length,
    duplicates: normalized.duplicates.reduce(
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
