import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RenderedFile } from "./adapter.js";

export async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

export async function writeRenderedFiles(options: {
  outputPath: string;
  files: RenderedFile[];
  force: boolean;
}): Promise<string[]> {
  const written: string[] = [];
  const outputIsFile =
    options.files.length === 1 && looksLikeFilePath(options.outputPath);

  if (outputIsFile) {
    const file = options.files[0];
    if (!file) return written;
    await writeOne(options.outputPath, file.content, options.force);
    written.push(options.outputPath);
    return written;
  }

  if (await pathExists(options.outputPath)) {
    const info = await stat(options.outputPath);
    if (info.isFile()) {
      throw new Error(
        `Output path ${options.outputPath} is a file, but this conversion produces ${options.files.length} files. Pass a directory.`,
      );
    }
  }

  for (const file of options.files) {
    const target = path.join(options.outputPath, file.relativePath);
    await writeOne(target, file.content, options.force);
    written.push(target);
  }
  return written;
}

async function writeOne(
  target: string,
  content: string,
  force: boolean,
): Promise<void> {
  if ((await pathExists(target)) && !force) {
    throw new Error(
      `Refusing to overwrite existing file ${target}. Pass --force to replace it.`,
    );
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, "utf8");
}

function looksLikeFilePath(outputPath: string): boolean {
  const base = path.basename(outputPath);
  return path.extname(base) !== "" || base.startsWith(".");
}

export function formatDryRun(files: RenderedFile[]): string {
  const chunks: string[] = [];
  for (const file of files) {
    chunks.push(`===== ${file.relativePath} =====`);
    chunks.push(file.content.replace(/\n$/, ""));
    chunks.push("");
  }
  return `${chunks.join("\n")}\n`;
}
