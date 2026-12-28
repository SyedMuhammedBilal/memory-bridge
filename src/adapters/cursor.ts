import type { CollectedFile, MemoryAdapter } from "../adapter.js";
import { formatLearnedPrefix } from "../markdown.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import {
  basenamePosix,
  matchesAnyPattern,
  normalizeRelative,
  slugify,
} from "../paths.js";
import type { MemoryCategory, MemoryEntry } from "../schema.js";
import {
  splitFrontmatter,
  yamlBoolean,
  yamlString,
  yamlStringList,
} from "../yaml.js";

const FILE_PATTERNS = [
  ".cursorrules",
  "**/.cursorrules",
  ".cursor/rules/**/*.mdc",
  "**/.cursor/rules/**/*.mdc",
  "*.mdc",
  "**/*.mdc",
];

export const cursorAdapter: MemoryAdapter = {
  name: "cursor",
  displayName: "Cursor",
  description:
    "Cursor project rules (.cursor/rules/*.mdc) and legacy .cursorrules.",
  filePatterns: FILE_PATTERNS,

  detect(context) {
    const files = context.files.filter(isCursorFile);
    if (files.length === 0) return undefined;
    const hasMdc = files.some((file) =>
      file.relativePath.toLowerCase().endsWith(".mdc"),
    );
    return {
      adapter: "cursor",
      confidence: hasMdc ? 0.97 : 0.9,
      files: files.map((file) => file.relativePath),
      reason: hasMdc
        ? "Found Cursor .mdc rule files."
        : "Found legacy .cursorrules.",
    };
  },

  parse(context) {
    const files = context.files.filter(isCursorFile);
    if (files.length === 0) {
      throw new Error("No Cursor rule files found.");
    }
    const entries: MemoryEntry[] = [];
    for (const file of files) {
      entries.push(...parseCursorFile(file));
    }
    return documentFromEntries(entries);
  },

  render(document) {
    const files = [];
    const always = document.entries.filter((entry) => isAlwaysApply(entry));
    const scoped = document.entries.filter((entry) => !isAlwaysApply(entry));

    files.push({
      relativePath: ".cursor/rules/memory-bridge.mdc",
      content: renderRuleFile({
        description: "Durable profile and behavior converted by memory-bridge",
        alwaysApply: true,
        entries: always,
      }),
    });

    const groups = groupScoped(scoped);
    for (const group of groups) {
      files.push({
        relativePath: `.cursor/rules/${group.slug}.mdc`,
        content: renderRuleFile(group),
      });
    }

    files.push({
      relativePath: ".cursorrules",
      content: renderLegacy(always),
    });

    return { files };
  },
};

function isCursorFile(file: CollectedFile): boolean {
  const relative = normalizeRelative(file.relativePath);
  const base = basenamePosix(relative).toLowerCase();
  if (base === ".cursorrules" || base === "cursorrules") return true;
  if (base.endsWith(".mdc")) return true;
  return matchesAnyPattern(relative, FILE_PATTERNS);
}

function parseCursorFile(file: CollectedFile): MemoryEntry[] {
  const base = basenamePosix(file.relativePath).toLowerCase();
  if (base === ".cursorrules" || base === "cursorrules") {
    return parseMarkdownFile({
      file: { ...file, content: file.content },
      adapter: "cursor",
      fallbackCategory: "behavior",
      extraTags: ["cursor:alwaysApply", "cursor:legacy"],
      sourceSection: ".cursorrules",
    });
  }

  const { data, body } = splitFrontmatter(file.content);
  const tags = cursorTags(data);
  const description = yamlString(data, "description");
  return parseMarkdownFile({
    file: { ...file, content: body },
    adapter: "cursor",
    fallbackCategory: categoryFromRule(file.relativePath, description, tags),
    extraTags: tags,
    sourceSection: description ?? basenamePosix(file.relativePath),
  });
}

function cursorTags(data: Record<string, unknown>): string[] {
  const tags: string[] = [];
  const description = yamlString(data, "description");
  if (description) tags.push(`cursor:description:${description}`);
  const alwaysApply = yamlBoolean(data, "alwaysApply");
  if (alwaysApply === true) tags.push("cursor:alwaysApply");
  if (alwaysApply === false) tags.push("cursor:alwaysApply:false");
  for (const glob of yamlStringList(data, "globs")) {
    tags.push(`cursor:glob:${glob}`);
  }
  return tags;
}

function categoryFromRule(
  relativePath: string,
  description: string | undefined,
  tags: string[],
): MemoryCategory {
  const haystack = `${relativePath} ${description ?? ""} ${tags.join(" ")}`.toLowerCase();
  if (/(profile|preference|user)/.test(haystack)) return "profile";
  if (/(world|project|people|context)/.test(haystack)) return "world";
  if (/(workstream|status|todo)/.test(haystack)) return "workstream";
  if (/(note|memory)/.test(haystack)) return "note";
  return "behavior";
}

function hasTag(entry: MemoryEntry, tag: string): boolean {
  return (entry.tags ?? []).includes(tag);
}

function isAlwaysApply(entry: MemoryEntry): boolean {
  if (hasTag(entry, "cursor:alwaysApply") || hasTag(entry, "cursor:legacy")) {
    return true;
  }
  if (hasTag(entry, "cursor:alwaysApply:false")) {
    return false;
  }
  if (globTags(entry).length > 0) {
    return false;
  }
  return entry.category === "profile" || entry.category === "behavior";
}

function globTags(entry: MemoryEntry): string[] {
  return (entry.tags ?? [])
    .filter((tag) => tag.startsWith("cursor:glob:"))
    .map((tag) => tag.slice("cursor:glob:".length));
}

function descriptionTag(entry: MemoryEntry): string | undefined {
  const tag = (entry.tags ?? []).find((item) =>
    item.startsWith("cursor:description:"),
  );
  return tag?.slice("cursor:description:".length);
}

interface RuleGroup {
  slug: string;
  description: string;
  alwaysApply: boolean;
  globs?: string[];
  entries: MemoryEntry[];
}

function groupScoped(entries: MemoryEntry[]): RuleGroup[] {
  const groups = new Map<string, RuleGroup>();
  for (const entry of entries) {
    const globs = globTags(entry);
    const description =
      descriptionTag(entry) ??
      `${titleCase(entry.category)} memories converted by memory-bridge`;
    const key = `${entry.category}|${globs.join(",")}|${description}`;
    const existing = groups.get(key);
    if (existing) {
      existing.entries.push(entry);
      continue;
    }
    const group: RuleGroup = {
      slug: slugify(`${entry.category}-${globs[0] ?? description}`),
      description,
      alwaysApply: false,
      entries: [entry],
    };
    if (globs.length > 0) group.globs = globs;
    groups.set(key, group);
  }
  return [...groups.values()];
}

function renderRuleFile(group: {
  description: string;
  alwaysApply: boolean;
  globs?: string[];
  entries: MemoryEntry[];
}): string {
  const lines = [
    "---",
    `description: ${JSON.stringify(group.description)}`,
  ];
  if (group.globs && group.globs.length > 0) {
    lines.push(`globs: ${group.globs.join(", ")}`);
  }
  lines.push(`alwaysApply: ${group.alwaysApply}`, "---", "");
  if (group.entries.length === 0) {
    lines.push("- No converted entries in this rule.", "");
    return `${lines.join("\n")}\n`;
  }
  for (const entry of group.entries) {
    const entity = entry.entity
      ? `[${entry.entity.kind}: ${entry.entity.name}] `
      : "";
    lines.push(
      `- ${formatLearnedPrefix(entry.learnedAt)}${entity}${entry.content}`,
    );
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function renderLegacy(entries: MemoryEntry[]): string {
  const lines = [
    "# Cursor rules converted by memory-bridge",
    "",
  ];
  for (const entry of entries) {
    lines.push(`- ${formatLearnedPrefix(entry.learnedAt)}${entry.content}`);
  }
  lines.push("");
  return lines.join("\n");
}

function titleCase(value: string): string {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}
