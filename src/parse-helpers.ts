import type { CollectedFile } from "./adapter.js";
import {
  blockCategory,
  blockSection,
  categoryFromHeading,
  isoDateFromUnknown,
  itemsFromBlock,
  splitMarkdownBlocks,
} from "./markdown.js";
import { createEntry } from "./normalize.js";
import {
  extractEntityPrefix,
  isGeneratedPlaceholder,
  parseSourceComment,
  stripHtmlComments,
} from "./provenance.js";
import type { MemoryCategory, MemoryEntry, MemorySource } from "./schema.js";
import { splitFrontmatter, yamlString } from "./yaml.js";

export function parseMarkdownFile(options: {
  file: CollectedFile;
  adapter: string;
  fallbackCategory: MemoryCategory;
  extraTags?: string[];
  sourceSection?: string;
}): MemoryEntry[] {
  const { data, body } = splitFrontmatter(options.file.content);
  const learnedAt =
    isoDateFromUnknown(data.modified) ??
    isoDateFromUnknown(data.learnedAt) ??
    isoDateFromUnknown(data.date);
  const description = yamlString(data, "description") ?? yamlString(data, "name");
  const blocks = splitMarkdownBlocks(body);
  const entries: MemoryEntry[] = [];

  if (blocks.length === 0 && body.trim() !== "") {
    const parsed = materializeItem({
      raw: body.trim(),
      learnedAt,
      adapter: options.adapter,
      path: options.file.relativePath,
      section: options.sourceSection ?? description,
      category: options.fallbackCategory,
      extraTags: options.extraTags,
    });
    if (parsed) entries.push(parsed);
    return entries;
  }

  for (const block of blocks) {
    if (isPreamble(block)) continue;
    const category = blockCategory(block, options.fallbackCategory);
    const section = options.sourceSection ?? blockSection(block) ?? description;
    const items = itemsFromBlock(block);
    for (const item of items) {
      const parsed = materializeItem({
        raw: item.content,
        learnedAt: item.learnedAt ?? learnedAt,
        adapter: options.adapter,
        path: options.file.relativePath,
        section,
        category,
        extraTags: options.extraTags,
        entity: block.entity,
      });
      if (parsed) entries.push(parsed);
    }
  }

  return entries;
}

function materializeItem(options: {
  raw: string;
  learnedAt?: string;
  adapter: string;
  path: string;
  section?: string;
  category: MemoryCategory;
  extraTags?: string[];
  entity?: MemoryEntry["entity"];
}): MemoryEntry | undefined {
  const restored = parseSourceComment(options.raw);
  const stripped = stripHtmlComments(options.raw);
  if (stripped === "" || isGeneratedPlaceholder(stripped)) return undefined;

  const extracted = extractEntityPrefix(stripped);
  const source: MemorySource = restored ?? {
    adapter: options.adapter,
    path: options.path,
  };
  if (!restored && options.section) source.section = options.section;

  return createEntry({
    category: options.category,
    content: extracted.content,
    learnedAt: options.learnedAt,
    source,
    tags: options.extraTags,
    entity: extracted.entity ?? options.entity,
  });
}

function isPreamble(block: { headingPath: string[]; lines: string[] }): boolean {
  const hasCategory = block.headingPath.some(
    (heading) => categoryFromHeading(heading) !== undefined,
  );
  if (hasCategory) return false;
  if (block.lines.some((line) => /^\s*(?:[-*+]|\d+\.)\s+\S/.test(line))) {
    return false;
  }
  const title = (block.headingPath[0] ?? "").trim().toLowerCase();
  return (
    title === "memory" ||
    title === "durable memory" ||
    title === "claude.md" ||
    title === "agents.md" ||
    title === "agents.override.md" ||
    title === "copilot instructions" ||
    title === "copilot-instructions.md" ||
    title === "windsurf rules" ||
    title === "cline rules" ||
    title === "gemini.md" ||
    title === "antigravity rules" ||
    title === "user" ||
    title === "soul"
  );
}

export function documentFromEntries(entries: MemoryEntry[]) {
  return {
    schemaVersion: "1.0" as const,
    entries,
  };
}
