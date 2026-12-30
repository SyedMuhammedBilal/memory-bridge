import type { CollectedFile, MemoryAdapter } from "../adapter.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import {
  basenamePosix,
  normalizeRelative,
  slugify,
} from "../paths.js";
import { formatEntryLine } from "../render.js";
import type { MemoryCategory, MemoryEntry } from "../schema.js";
import { splitFrontmatter, yamlString } from "../yaml.js";

const FILE_PATTERNS = [
  ".clinerules",
  "**/.clinerules",
  ".clinerules/**/*.md",
  "**/.clinerules/**/*.md",
  ".roo/rules/**/*.md",
  "**/.roo/rules/**/*.md",
];

const CATEGORY_HEADINGS: Record<MemoryCategory, string> = {
  profile: "Profile",
  behavior: "Behavior",
  world: "World",
  workstream: "Workstream",
  note: "Notes",
};

export const clineAdapter: MemoryAdapter = {
  name: "cline",
  displayName: "Cline / Roo Code",
  description:
    "Cline .clinerules (file or directory) and Roo Code .roo/rules/*.md project rules.",
  filePatterns: FILE_PATTERNS,

  detect(context) {
    const files = context.files.filter(isClineFile);
    if (files.length === 0) return undefined;
    const hasCline = files.some((file) => isClineRulesPath(file.relativePath));
    const hasRoo = files.some((file) => isRooRulesFile(file.relativePath));
    return {
      adapter: "cline",
      confidence: hasCline ? 0.97 : 0.95,
      files: files.map((file) => file.relativePath),
      reason: hasCline
        ? hasRoo
          ? "Found Cline .clinerules and Roo Code .roo/rules markdown."
          : "Found Cline .clinerules."
        : "Found Roo Code .roo/rules markdown.",
    };
  },

  parse(context) {
    const files = context.files.filter(isClineFile);
    if (files.length === 0) {
      throw new Error("No Cline or Roo Code rule files found.");
    }
    const entries: MemoryEntry[] = [];
    for (const file of files) {
      entries.push(...parseClineFile(file));
    }
    return documentFromEntries(entries);
  },

  render(document) {
    const roo = document.entries.filter((entry) => isRooEntry(entry));
    const directory = document.entries.filter(
      (entry) => !isRooEntry(entry) && isDirectoryEntry(entry),
    );
    const fileEntries = document.entries.filter(
      (entry) => !isRooEntry(entry) && !isDirectoryEntry(entry),
    );

    const files = [];
    if (fileEntries.length > 0 || (roo.length === 0 && directory.length === 0)) {
      files.push({
        relativePath: ".clinerules",
        content: renderClineFile(fileEntries),
      });
    }

    const dirGroups = groupByCategory(directory);
    for (const group of dirGroups) {
      files.push({
        relativePath: `.clinerules/${group.category}.md`,
        content: renderCategoryFile(group.category, group.entries, "Cline"),
      });
    }

    const rooGroups = groupRoo(roo);
    for (const group of rooGroups) {
      files.push({
        relativePath: `.roo/rules/${group.slug}.md`,
        content: renderRooFile(group),
      });
    }

    return { files };
  },
};

function isClineFile(file: CollectedFile): boolean {
  return (
    isClineRulesPath(file.relativePath) || isRooRulesFile(file.relativePath)
  );
}

function isClineRulesPath(relativePath: string): boolean {
  const relative = normalizeRelative(relativePath).toLowerCase();
  const base = basenamePosix(relative);
  if (base === ".clinerules" || base === "clinerules") return true;
  if (!relative.endsWith(".md")) return false;
  return (
    relative.startsWith(".clinerules/") || relative.includes("/.clinerules/")
  );
}

function isClineDirectoryFile(relativePath: string): boolean {
  const relative = normalizeRelative(relativePath).toLowerCase();
  if (!relative.endsWith(".md")) return false;
  return (
    relative.startsWith(".clinerules/") || relative.includes("/.clinerules/")
  );
}

function isRooRulesFile(relativePath: string): boolean {
  const relative = normalizeRelative(relativePath).toLowerCase();
  if (!relative.endsWith(".md")) return false;
  return relative.startsWith(".roo/rules/") || relative.includes("/.roo/rules/");
}

function parseClineFile(file: CollectedFile): MemoryEntry[] {
  if (isRooRulesFile(file.relativePath)) {
    const { data } = splitFrontmatter(file.content);
    const tags = ["cline:roo"];
    const description = yamlString(data, "description");
    if (description) tags.push(`cline:description:${description}`);
    return parseMarkdownFile({
      file,
      adapter: "cline",
      fallbackCategory: categoryFromRule(file.relativePath, description),
      extraTags: tags,
      sourceSection: description ?? basenamePosix(file.relativePath),
    });
  }

  const extraTags = isClineDirectoryFile(file.relativePath)
    ? ["cline:directory"]
    : ["cline:file"];
  return parseMarkdownFile({
    file,
    adapter: "cline",
    fallbackCategory: isClineDirectoryFile(file.relativePath)
      ? categoryFromRule(file.relativePath, undefined)
      : "behavior",
    extraTags,
    sourceSection: isClineDirectoryFile(file.relativePath)
      ? basenamePosix(file.relativePath)
      : ".clinerules",
  });
}

function categoryFromRule(
  relativePath: string,
  description: string | undefined,
): MemoryCategory {
  const fileHint = relativePath.toLowerCase();
  if (/(^|[/_-])profile([/_-]|$)/.test(fileHint)) return "profile";
  if (/(^|[/_-])(world|project|people)([/_-]|$)/.test(fileHint)) return "world";
  if (/(^|[/_-])(workstream|status|todo)([/_-]|$)/.test(fileHint)) {
    return "workstream";
  }
  if (/(^|[/_-])(note|notes)([/_-]|$)/.test(fileHint)) return "note";

  const generated = /converted by memory-bridge/i.test(description ?? "");
  if (!generated) {
    const haystack = `${description ?? ""}`.toLowerCase();
    if (/(^|[^a-z])(profile|preference)([^a-z]|$)/.test(haystack)) return "profile";
    if (/(^|[^a-z])(world|project|people|context)([^a-z]|$)/.test(haystack)) {
      return "world";
    }
    if (/(^|[^a-z])(workstream|status|todo)([^a-z]|$)/.test(haystack)) {
      return "workstream";
    }
    if (/(^|[^a-z])(note|memory)([^a-z]|$)/.test(haystack)) return "note";
  }
  return "behavior";
}

function hasTag(entry: MemoryEntry, tag: string): boolean {
  return (entry.tags ?? []).includes(tag);
}

function isRooEntry(entry: MemoryEntry): boolean {
  if (hasTag(entry, "cline:roo")) return true;
  const path = entry.source?.path?.toLowerCase() ?? "";
  return path.includes(".roo/rules/");
}

function isDirectoryEntry(entry: MemoryEntry): boolean {
  if (hasTag(entry, "cline:directory")) return true;
  const path = entry.source?.path?.toLowerCase() ?? "";
  return path.includes(".clinerules/");
}

function descriptionTag(entry: MemoryEntry): string | undefined {
  const tag = (entry.tags ?? []).find((item) =>
    item.startsWith("cline:description:"),
  );
  return tag?.slice("cline:description:".length);
}

interface CategoryGroup {
  category: MemoryCategory;
  entries: MemoryEntry[];
}

interface RooGroup {
  slug: string;
  description: string;
  entries: MemoryEntry[];
}

function groupByCategory(entries: MemoryEntry[]): CategoryGroup[] {
  const order: MemoryCategory[] = [
    "profile",
    "behavior",
    "world",
    "workstream",
    "note",
  ];
  return order
    .map((category) => ({
      category,
      entries: entries.filter((entry) => entry.category === category),
    }))
    .filter((group) => group.entries.length > 0);
}

function groupRoo(entries: MemoryEntry[]): RooGroup[] {
  const groups = new Map<string, RooGroup>();
  for (const entry of entries) {
    const description =
      descriptionTag(entry) ??
      `${titleCase(entry.category)} memories converted by memory-bridge`;
    const key = `${entry.category}|${description}`;
    const existing = groups.get(key);
    if (existing) {
      existing.entries.push(entry);
      continue;
    }
    groups.set(key, {
      slug: slugify(`${entry.category}-${description}`),
      description,
      entries: [entry],
    });
  }
  return [...groups.values()];
}

function renderClineFile(entries: MemoryEntry[]): string {
  const lines = [
    "# Cline rules",
    "",
    "Cline rules converted by memory-bridge.",
    "",
  ];
  if (entries.length === 0) {
    lines.push("- Follow existing project conventions.", "");
    return `${lines.join("\n")}\n`;
  }
  writeCategorized(lines, entries);
  return `${lines.join("\n")}\n`;
}

function renderCategoryFile(
  category: MemoryCategory,
  entries: MemoryEntry[],
  label: string,
): string {
  const lines = [
    `# ${CATEGORY_HEADINGS[category]}`,
    "",
    `${label} ${CATEGORY_HEADINGS[category].toLowerCase()} converted by memory-bridge.`,
    "",
  ];
  writeEntries(lines, entries);
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function renderRooFile(group: RooGroup): string {
  const lines = [
    "---",
    `description: ${JSON.stringify(group.description)}`,
    "---",
    "",
  ];
  writeEntries(lines, group.entries);
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function writeCategorized(lines: string[], entries: MemoryEntry[]): void {
  const categories = uniqueCategories(entries);
  for (const category of categories) {
    const bucket = entries.filter((entry) => entry.category === category);
    if (bucket.length === 0) continue;
    lines.push(`## ${CATEGORY_HEADINGS[category]}`, "");
    writeEntries(lines, bucket);
    lines.push("");
  }
}

function writeEntries(lines: string[], entries: MemoryEntry[]): void {
  let currentEntity = "";
  for (const entry of entries) {
    const entityLabel = entry.entity
      ? `${entry.entity.kind}: ${entry.entity.name}`
      : "";
    if (entityLabel && entityLabel !== currentEntity) {
      if (currentEntity !== "") lines.push("");
      lines.push(`### ${entityLabel}`, "");
      currentEntity = entityLabel;
    }
    if (!entityLabel && currentEntity !== "") currentEntity = "";
    lines.push(formatEntryLine(entry, { entityPrefix: true }));
  }
}

function uniqueCategories(entries: MemoryEntry[]): MemoryCategory[] {
  const order: MemoryCategory[] = [
    "profile",
    "behavior",
    "world",
    "workstream",
    "note",
  ];
  return order.filter((category) =>
    entries.some((entry) => entry.category === category),
  );
}

function titleCase(value: string): string {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}
