import { collectInput } from "./collect.js";
import { detectContext, pickAdapter } from "./detect.js";
import { normalizeDocument, type NormalizeResult } from "./normalize.js";
import { getAdapter } from "./registry.js";
import type { MemoryDocument } from "./schema.js";

export interface LoadedMemory {
  adapter: string;
  path: string;
  files: string[];
  raw: MemoryDocument;
  normalized: NormalizeResult;
}

export async function loadMemory(
  inputPath: string,
  from?: string,
  flagName = "--from",
): Promise<LoadedMemory> {
  const context = await collectInput(inputPath);
  const adapterName =
    from ?? pickAdapter(detectContext(context), flagName).adapter;
  const adapter = getAdapter(adapterName);
  const raw = adapter.parse(context);
  const normalized = normalizeDocument(raw);
  return {
    adapter: adapter.name,
    path: inputPath,
    files:
      adapter.detect(context)?.files ??
      context.files.map((file) => file.relativePath),
    raw,
    normalized,
  };
}

export function documentOf(loaded: LoadedMemory): MemoryDocument {
  return loaded.normalized.document;
}
