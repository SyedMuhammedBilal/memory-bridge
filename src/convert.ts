import { collectInput } from "./collect.js";
import { detectContext, pickAdapter } from "./detect.js";
import { normalizeDocument } from "./normalize.js";
import { getAdapter } from "./registry.js";
import type { RenderedFile } from "./adapter.js";
import type { MemoryDocument } from "./schema.js";

export interface ConvertOptions {
  from?: string;
  to: string;
  input: string;
}

export interface ConvertResult {
  from: string;
  to: string;
  input: string;
  document: MemoryDocument;
  files: RenderedFile[];
  duplicatesRemoved: number;
}

export async function convertMemory(
  options: ConvertOptions,
): Promise<ConvertResult> {
  const context = await collectInput(options.input);
  const fromName =
    options.from ?? pickAdapter(detectContext(context)).adapter;
  const from = getAdapter(fromName);
  const to = getAdapter(options.to);
  const parsed = from.parse(context);
  const normalized = normalizeDocument(parsed);
  const rendered = to.render(normalized.document);
  return {
    from: from.name,
    to: to.name,
    input: options.input,
    document: normalized.document,
    files: rendered.files,
    duplicatesRemoved: normalized.duplicates.reduce(
      (sum, group) => sum + Math.max(0, group.ids.length - 1),
      0,
    ),
  };
}
