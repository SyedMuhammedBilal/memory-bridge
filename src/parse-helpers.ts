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
    const source: MemorySource = {
      adapter: options.adapter,
      path: options.file.relativePath,
    };
    if (options.sourceSection ?? description) {
      source.section = options.sourceSection ?? description;
    }
    entries.push(
      createEntry({
        category: options.fallbackCategory,
        content: body.trim(),
        learnedAt,
        source,
        tags: options.extraTags,
      }),
    );
    return entries;
  }

  for (const block of blocks) {
    if (isPreamble(block)) continue;
    const category = blockCategory(block, options.fallbackCategory);
    const section = options.sourceSection ?? blockSection(block) ?? description;
    const items = itemsFromBlock(block);
    for (const item of items) {
      const source: MemorySource = {
        adapter: options.adapter,
        path: options.file.relativePath,
      };
      if (section) source.section = section;
      entries.push(
        createEntry({
          category,
          content: item.content,
          learnedAt: item.learnedAt ?? learnedAt,
          source,
          tags: options.extraTags,
          entity: block.entity,
        }),
      );
    }
  }

  return entries;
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
    title === "agents.override.md"
  );
}

export function documentFromEntries(entries: MemoryEntry[]) {
  return {
    schemaVersion: "1.0" as const,
    entries,
  };
}
