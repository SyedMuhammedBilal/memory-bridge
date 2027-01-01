import { stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CollectedFile } from "./adapter.js";
import { collectInput } from "./collect.js";
import { dedupeKey, normalizeContent } from "./ids.js";
import {
  entriesContradict,
  isPlaceholderNoise,
  lintDocument,
  loadLintMemory,
  type LintFinding,
  type LintResult,
} from "./lint.js";
import { lintReferences } from "./lint-refs.js";
import {
  extractLearnedDate,
  formatLearnedPrefix,
  isBullet,
} from "./markdown.js";
import {
  isGeneratedPlaceholder,
  stripHtmlComments,
} from "./provenance.js";
import { looksLikeMem0, renderMem0Json } from "./adapters/mem0.js";
import { getAdapter } from "./registry.js";
import {
  cloneEntry,
  type MemoryDocument,
  type MemoryEntry,
  type MemorySource,
} from "./schema.js";
import { isNearDuplicate } from "./similarity.js";
import { splitFrontmatter } from "./yaml.js";

export type LintFixKind =
  | "collapse-duplicate"
  | "collapse-near-duplicate"
  | "strip-placeholder";

export interface LintFixAction {
  kind: LintFixKind;
  keptId?: string;
  droppedIds: string[];
  content?: string;
  learnedAt?: string;
  source?: MemorySource;
}

export interface LintFixFile {
  relativePath: string;
  content: string;
}

export interface LintFixResult extends LintResult {
  dryRun: boolean;
  written: boolean;
  fixes: LintFixAction[];
  filesChanged: LintFixFile[];
  remaining: LintFinding[];
}

export interface LintFixOptions {
  from?: string;
  staleDays?: number;
  now?: Date;
  dryRun?: boolean;
  force?: boolean;
}

interface Occurrence {
  index: number;
  adapter: string;
  filePath: string;
  entry: MemoryEntry;
}

interface PlannedOccurrence extends Occurrence {
  keep: boolean;
  learnedAt?: string;
  kind?: LintFixKind;
}

export async function lintFixPath(
  inputPath: string,
  options: LintFixOptions = {},
): Promise<LintFixResult> {
  const loaded = await loadLintMemory(inputPath, options.from);
  const context = await collectInput(inputPath);
  const occurrences = collectOccurrences(context.files, loaded.adapters);
  const planned = planFixes(occurrences);
  const rewritten = rewriteFiles(context.files, planned, loaded.adapters);
  const filesChanged = rewritten.filter((file) => {
    const original = context.files.find(
      (item) => item.relativePath === file.relativePath,
    );
    return (original?.content ?? "") !== file.content;
  });
  // --fix never rewrites stale references, so they also remain afterwards.
  const afterFix = documentFromPlanned(planned);
  const remaining = [
    ...lintDocument(afterFix, {
      now: options.now,
      staleDays: options.staleDays,
    }),
    ...(await lintReferences(inputPath, afterFix.entries)),
  ];
  const originalFindings = [
    ...lintDocument(loaded.document, {
      now: options.now,
      staleDays: options.staleDays,
    }),
    ...(await lintReferences(inputPath, loaded.document.entries)),
  ];

  const dryRun = Boolean(options.dryRun);
  const force = Boolean(options.force);
  if (!dryRun && filesChanged.length > 0 && !force) {
    throw new Error(
      `Refusing to overwrite existing files in ${inputPath}. Pass --dry-run to preview or --force to write lint --fix changes.`,
    );
  }

  let written = false;
  if (!dryRun && filesChanged.length > 0) {
    await writeFixedFiles(inputPath, context.rootPath, filesChanged);
    written = true;
  }

  return {
    adapter: loaded.adapters.join(", "),
    adapters: loaded.adapters,
    path: loaded.path,
    files: loaded.files,
    total: loaded.document.entries.length,
    findings: originalFindings,
    counts: {
      warn: originalFindings.filter((finding) => finding.severity === "warn")
        .length,
      info: originalFindings.filter((finding) => finding.severity === "info")
        .length,
    },
    dryRun,
    written,
    fixes: summarizeFixes(planned),
    filesChanged,
    remaining,
  };
}

export function formatLintFix(result: LintFixResult): string {
  const adapterLabel =
    result.adapters.length > 1 ? result.adapters.join(", ") : result.adapter;
  const lines = [
    `Lint --fix ${result.path} (${adapterLabel})`,
    `Files: ${result.files.join(", ") || "(none)"}`,
    `Entries: ${result.total}`,
    `Fixes: ${result.fixes.length}`,
  ];
  if (result.fixes.length === 0) {
    lines.push("No deterministic fixes available.");
  } else {
    lines.push("");
    for (const fix of result.fixes) {
      const date = fix.learnedAt ? ` (learned ${fix.learnedAt})` : "";
      const kept = fix.keptId ? ` kept ${fix.keptId}` : "";
      lines.push(
        `[${fix.kind}]${kept}${date}: ${fix.content ?? fix.droppedIds.join(", ")}`,
      );
    }
  }
  if (result.filesChanged.length > 0) {
    lines.push("");
    for (const file of result.filesChanged) {
      lines.push(`===== ${file.relativePath} =====`);
      lines.push(file.content.replace(/\n$/, ""));
      lines.push("");
    }
  }
  if (result.dryRun) {
    lines.push("Dry run: no files written.");
  } else if (result.written) {
    lines.push(`Wrote ${result.filesChanged.length} file(s) after lint --fix.`);
  }
  return `${lines.join("\n")}\n`;
}

function collectOccurrences(
  files: CollectedFile[],
  adapters: string[],
): Occurrence[] {
  const occurrences: Occurrence[] = [];
  let index = 0;
  for (const adapterName of adapters) {
    for (const file of filesForAdapter(adapterName, files)) {
      for (const entry of parseFileEntries(adapterName, file)) {
        occurrences.push({
          index,
          adapter: adapterName,
          filePath: file.relativePath,
          entry,
        });
        index += 1;
      }
    }
  }
  return occurrences;
}

function filesForAdapter(
  adapterName: string,
  files: CollectedFile[],
): CollectedFile[] {
  const adapter = getAdapter(adapterName);
  const detected = adapter.detect({
    inputPath: "",
    rootPath: "",
    files,
  });
  const names = new Set(detected?.files ?? []);
  const selected =
    names.size > 0
      ? files.filter((file) => names.has(file.relativePath))
      : files;
  if (adapterName === "claude-code" || adapterName === "markdown") {
    const hasTopics = selected.some((file) => isTopicMemory(file.relativePath));
    if (hasTopics) {
      return selected.filter(
        (file) => basename(file.relativePath) !== "memory.md",
      );
    }
  }
  return selected;
}

function parseFileEntries(
  adapterName: string,
  file: CollectedFile,
): MemoryEntry[] {
  const adapter = getAdapter(adapterName);
  try {
    return adapter.parse({
      inputPath: file.relativePath,
      rootPath: "",
      files: [file],
    }).entries;
  } catch {
    return [];
  }
}

function planFixes(occurrences: Occurrence[]): PlannedOccurrence[] {
  const planned: PlannedOccurrence[] = occurrences.map((item) => ({
    ...item,
    keep: true,
    learnedAt: item.entry.learnedAt,
  }));

  for (const item of planned) {
    if (
      isPlaceholderNoise(item.entry.content) ||
      isGeneratedPlaceholder(item.entry.content)
    ) {
      item.keep = false;
      item.kind = "strip-placeholder";
    }
  }

  const kept = planned.filter((item) => item.keep);
  const parent = kept.map((_, index) => index);

  const find = (index: number): number => {
    let current = index;
    while (parent[current] !== current) {
      const next = parent[current];
      if (next === undefined) break;
      parent[current] = parent[next] ?? next;
      current = parent[current] ?? current;
    }
    return current;
  };
  const union = (left: number, right: number) => {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  };

  for (let i = 0; i < kept.length; i += 1) {
    const left = kept[i];
    if (!left) continue;
    for (let j = i + 1; j < kept.length; j += 1) {
      const right = kept[j];
      if (!right) continue;
      if (left.adapter !== right.adapter) continue;
      if (entriesContradict(left.entry, right.entry)) continue;
      const exact =
        dedupeKey(left.entry.category, left.entry.content, left.entry.entity) ===
        dedupeKey(right.entry.category, right.entry.content, right.entry.entity);
      const near =
        left.entry.category === right.entry.category &&
        sameEntity(left.entry, right.entry) &&
        isNearDuplicate(left.entry.content, right.entry.content);
      if (exact || near) union(i, j);
    }
  }

  const groups = new Map<number, PlannedOccurrence[]>();
  for (let i = 0; i < kept.length; i += 1) {
    const item = kept[i];
    if (!item) continue;
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(item);
    groups.set(root, list);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keeper = pickKeeper(group);
    const earliest = earliestDate(group);
    const exact = group.every(
      (item) =>
        dedupeKey(item.entry.category, item.entry.content, item.entry.entity) ===
        dedupeKey(
          keeper.entry.category,
          keeper.entry.content,
          keeper.entry.entity,
        ),
    );
    for (const item of group) {
      item.kind = exact ? "collapse-duplicate" : "collapse-near-duplicate";
      if (item.index === keeper.index) {
        item.keep = true;
        item.learnedAt = earliest ?? item.entry.learnedAt;
        continue;
      }
      item.keep = false;
    }
  }

  return planned;
}

function pickKeeper(group: PlannedOccurrence[]): PlannedOccurrence {
  const dated = [...group]
    .filter((item) => item.entry.learnedAt)
    .sort((left, right) => {
      const date = (left.entry.learnedAt ?? "").localeCompare(
        right.entry.learnedAt ?? "",
      );
      if (date !== 0) return date;
      return left.index - right.index;
    });
  if (dated[0]) return dated[0];
  return [...group].sort((left, right) => left.index - right.index)[0]!;
}

function earliestDate(group: PlannedOccurrence[]): string | undefined {
  return group
    .map((item) => item.entry.learnedAt)
    .filter((value): value is string => Boolean(value))
    .sort()[0];
}

function sameEntity(left: MemoryEntry, right: MemoryEntry): boolean {
  const a = left.entity
    ? `${left.entity.kind.toLowerCase()}:${left.entity.name.toLowerCase()}`
    : "";
  const b = right.entity
    ? `${right.entity.kind.toLowerCase()}:${right.entity.name.toLowerCase()}`
    : "";
  return a === b;
}

function rewriteFiles(
  files: CollectedFile[],
  planned: PlannedOccurrence[],
  adapters: string[],
): LintFixFile[] {
  const rewritten: LintFixFile[] = [];
  const byFile = new Map<string, PlannedOccurrence[]>();
  for (const item of planned) {
    const list = byFile.get(item.filePath) ?? [];
    list.push(item);
    byFile.set(item.filePath, list);
  }

  for (const file of files) {
    const items = byFile.get(file.relativePath);
    if (!items || items.length === 0) continue;
    if (file.relativePath.toLowerCase().endsWith(".json")) {
      if (adapters.includes("mem0") && looksLikeMem0(file.content)) {
        rewritten.push({
          relativePath: file.relativePath,
          content: rewriteMem0(items),
        });
        continue;
      }
      if (adapters.includes("json")) {
        rewritten.push({
          relativePath: file.relativePath,
          content: rewriteJson(items),
        });
        continue;
      }
    }
    rewritten.push({
      relativePath: file.relativePath,
      content: rewriteMarkdown(file.content, items),
    });
  }
  return rewritten;
}

function rewriteJson(items: PlannedOccurrence[]): string {
  const kept = items
    .filter((item) => item.keep)
    .map((item) => {
      const entry = cloneEntry(item.entry);
      if (item.learnedAt) entry.learnedAt = item.learnedAt;
      return entry;
    });
  return `${JSON.stringify({ schemaVersion: "1.0", entries: kept }, null, 2)}\n`;
}

function rewriteMem0(items: PlannedOccurrence[]): string {
  const kept = items
    .filter((item) => item.keep)
    .map((item) => {
      const entry = cloneEntry(item.entry);
      if (item.learnedAt) entry.learnedAt = item.learnedAt;
      return entry;
    });
  return renderMem0Json(kept);
}

function rewriteMarkdown(content: string, items: PlannedOccurrence[]): string {
  const split = splitFrontmatter(content);
  const prefix =
    split.raw === "" && !content.replace(/^\uFEFF/, "").startsWith("---")
      ? ""
      : content.slice(0, content.length - split.body.length);
  const lines = split.body.replace(/\r\n/g, "\n").split("\n");
  const output: string[] = [];
  let cursor = 0;
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (
      line.trim() === "" ||
      /^#{1,6}\s+\S/.test(line) ||
      line.trim().startsWith("```") ||
      /^\s*<!--[\s\S]*-->\s*$/.test(line)
    ) {
      output.push(line);
      index += 1;
      continue;
    }

    if (isBullet(line) || isEntryParagraph(line)) {
      const blockLines = [line];
      if (!isBullet(line)) {
        let look = index + 1;
        while (look < lines.length) {
          const next = lines[look] ?? "";
          if (
            next.trim() === "" ||
            isBullet(next) ||
            /^#{1,6}\s+\S/.test(next)
          ) {
            break;
          }
          blockLines.push(next);
          look += 1;
        }
        index = look;
      } else {
        index += 1;
      }

      const rawItem = blockLines.join(" ").replace(/\s+/g, " ").trim();
      const stripped = stripHtmlComments(rawItem);
      if (stripped === "" || isGeneratedPlaceholder(stripped)) {
        output.push(...blockLines);
        continue;
      }

      const planned = items[cursor];
      cursor += 1;
      if (!planned) {
        output.push(...blockLines);
        continue;
      }
      if (!planned.keep) continue;
      output.push(...rewriteKeptBlock(blockLines, planned));
      continue;
    }

    output.push(line);
    index += 1;
  }

  const rewrittenBody = `${output.join("\n").replace(/\n*$/, "\n")}`;
  if (!prefix) return rewrittenBody;
  const glue = prefix.endsWith("\n") ? "" : "\n";
  return `${prefix}${glue}${rewrittenBody}`;
}

function isEntryParagraph(line: string): boolean {
  const trimmed = line.trim();
  return trimmed !== "" && !trimmed.startsWith("#") && !trimmed.startsWith("```");
}

function rewriteKeptBlock(
  blockLines: string[],
  planned: PlannedOccurrence,
): string[] {
  if (blockLines.length !== 1) return blockLines;
  const original = blockLines[0] ?? "";
  const extracted = extractLearnedDate(original);
  const nextDate = planned.learnedAt;
  if (!nextDate || nextDate === extracted.learnedAt) {
    return [original];
  }
  if (extracted.learnedAt) {
    return [original.replace(extracted.learnedAt, nextDate)];
  }
  const indent = original.match(/^\s*/)?.[0] ?? "";
  const bulletMatch = original.match(/^(\s*(?:[-*+]|\d+\.)\s+)/);
  const bullet = bulletMatch?.[1] ?? `${indent}- `;
  const rest = original.slice(bulletMatch?.[0].length ?? 0);
  return [`${bullet}${formatLearnedPrefix(nextDate)}${rest}`];
}

function documentFromPlanned(planned: PlannedOccurrence[]): MemoryDocument {
  return {
    schemaVersion: "1.0",
    entries: planned
      .filter((item) => item.keep)
      .map((item) => {
        const entry = cloneEntry(item.entry);
        if (item.learnedAt) entry.learnedAt = item.learnedAt;
        return Object.assign(entry, { lintAdapter: item.adapter });
      }),
  };
}

function summarizeFixes(planned: PlannedOccurrence[]): LintFixAction[] {
  const actions: LintFixAction[] = [];
  for (const item of planned) {
    if (item.keep || item.kind !== "strip-placeholder") continue;
    actions.push({
      kind: "strip-placeholder",
      droppedIds: [item.entry.id],
      content: item.entry.content,
      source: item.entry.source,
    });
  }

  const keepers = planned.filter(
    (item) =>
      item.keep &&
      (item.kind === "collapse-duplicate" ||
        item.kind === "collapse-near-duplicate"),
  );
  for (const keeper of keepers) {
    const dropped = planned.filter((peer) => {
      if (peer.keep || peer.kind !== keeper.kind) return false;
      if (peer.adapter !== keeper.adapter) return false;
      if (keeper.kind === "collapse-duplicate") {
        return (
          dedupeKey(peer.entry.category, peer.entry.content, peer.entry.entity) ===
          dedupeKey(
            keeper.entry.category,
            keeper.entry.content,
            keeper.entry.entity,
          )
        );
      }
      return (
        peer.entry.category === keeper.entry.category &&
        sameEntity(peer.entry, keeper.entry) &&
        (isNearDuplicate(peer.entry.content, keeper.entry.content) ||
          normalizeContent(peer.entry.content) ===
            normalizeContent(keeper.entry.content))
      );
    });
    if (dropped.length === 0) continue;
    actions.push({
      kind: keeper.kind ?? "collapse-duplicate",
      keptId: keeper.entry.id,
      droppedIds: dropped.map((peer) => peer.entry.id),
      content: keeper.entry.content,
      learnedAt: keeper.learnedAt,
      source: keeper.entry.source,
    });
  }
  return actions;
}

async function writeFixedFiles(
  inputPath: string,
  rootPath: string,
  files: LintFixFile[],
): Promise<void> {
  const info = await stat(path.resolve(inputPath));
  for (const file of files) {
    const target = info.isFile()
      ? path.resolve(inputPath)
      : path.join(rootPath, file.relativePath);
    await writeFile(target, file.content, "utf8");
  }
}

function isTopicMemory(relativePath: string): boolean {
  const relative = relativePath.replace(/\\/g, "/").toLowerCase();
  const base = basename(relative);
  if (base === "memory.md") return false;
  return (
    (relative.startsWith("memory/") ||
      relative.startsWith("memories/") ||
      relative.includes("/memory/") ||
      relative.includes("/memories/")) &&
    relative.endsWith(".md")
  );
}

function basename(relativePath: string): string {
  const parts = relativePath.replace(/\\/g, "/").split("/");
  return (parts[parts.length - 1] ?? relativePath).toLowerCase();
}
