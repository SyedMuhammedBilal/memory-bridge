import type { MemoryDocument } from "./schema.js";

export interface CollectedFile {
  relativePath: string;
  absolutePath: string;
  content: string;
}

export interface AdapterContext {
  inputPath: string;
  rootPath: string;
  files: CollectedFile[];
}

export interface DetectMatch {
  adapter: string;
  confidence: number;
  files: string[];
  reason: string;
}

export interface RenderedFile {
  relativePath: string;
  content: string;
}

export interface RenderResult {
  files: RenderedFile[];
}

export interface MemoryAdapter {
  name: string;
  displayName: string;
  description: string;
  filePatterns: string[];
  detect(context: AdapterContext): DetectMatch | undefined;
  parse(context: AdapterContext): MemoryDocument;
  render(document: MemoryDocument): RenderResult;
}

export function filesMatching(
  files: CollectedFile[],
  predicate: (file: CollectedFile) => boolean,
): CollectedFile[] {
  return files.filter(predicate);
}

export function findFile(
  files: CollectedFile[],
  relativePath: string,
): CollectedFile | undefined {
  const needle = relativePath.replace(/\\/g, "/").toLowerCase();
  return files.find(
    (file) => file.relativePath.replace(/\\/g, "/").toLowerCase() === needle,
  );
}
