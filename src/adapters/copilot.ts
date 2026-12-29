import type { CollectedFile, MemoryAdapter } from "../adapter.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import {
  basenamePosix,
  normalizeRelative,
  slugify,
} from "../paths.js";
import { formatEntryLine } from "../render.js";
import type { MemoryCategory, MemoryEntry } from "../schema.js";
import {
  splitFrontmatter,
  yamlString,
  yamlStringList,
} from "../yaml.js";

const FILE_PATTERNS = [
  ".github/copilot-instructions.md",
  "**/.github/copilot-instructions.md",
  ".github/instructions/**/*.instructions.md",
  "**/.github/instructions/**/*.instructions.md",
];

const CATEGORY_HEADINGS: Record<MemoryCategory, string> = {
  profile: "Profile",
  behavior: "Behavior",
  world: "World",
  workstream: "Workstream",
  note: "Notes",
};

export const copilotAdapter: MemoryAdapter = {
  name: "copilot",
  displayName: "GitHub Copilot",
  description:
    "GitHub Copilot repository instructions (.github/copilot-instructions.md) and path-scoped .github/instructions/*.instructions.md files.",
  filePatterns: FILE_PATTERNS,

  detect(context) {
    const files = context.files.filter(isCopilotFile);
    if (files.length === 0) return undefined;
    const hasRepoWide = files.some((file) => isRepoWideFile(file.relativePath));
    const hasScoped = files.some((file) => isScopedInstructionsFile(file.relativePath));
    return {
      adapter: "copilot",
      confidence: hasRepoWide ? 0.97 : 0.95,
      files: files.map((file) => file.relativePath),
      reason: hasRepoWide
        ? hasScoped
          ? "Found GitHub Copilot repository and path-scoped instruction files."
          : "Found GitHub Copilot repository instructions."
        : "Found GitHub Copilot path-scoped instruction files.",
    };
  },

  parse(context) {
    const files = context.files.filter(isCopilotFile);
    if (files.length === 0) {
      throw new Error("No GitHub Copilot instruction files found.");
    }
    const entries: MemoryEntry[] = [];
    for (const file of files) {
      entries.push(...parseCopilotFile(file));
    }
    return documentFromEntries(entries);
  },

  render(document) {
    const files = [];
    const repoWide = document.entries.filter((entry) => isRepoWide(entry));
    const scoped = document.entries.filter((entry) => !isRepoWide(entry));

    files.push({
      relativePath: ".github/copilot-instructions.md",
      content: renderRepoWide(repoWide),
    });

    const groups = groupScoped(scoped);
    for (const group of groups) {
      files.push({
        relativePath: `.github/instructions/${group.slug}.instructions.md`,
        content: renderScopedFile(group),
      });
    }

    return { files };
  },
};

function isCopilotFile(file: CollectedFile): boolean {
  return (
    isRepoWideFile(file.relativePath) ||
    isScopedInstructionsFile(file.relativePath)
  );
}

function isRepoWideFile(relativePath: string): boolean {
  const relative = normalizeRelative(relativePath).toLowerCase();
  const base = basenamePosix(relative);
  if (base !== "copilot-instructions.md") return false;
  return (
    relative === "copilot-instructions.md" ||
    relative.endsWith("/.github/copilot-instructions.md") ||
    relative === ".github/copilot-instructions.md" ||
    relative.includes("/.github/copilot-instructions.md")
  );
}

function isScopedInstructionsFile(relativePath: string): boolean {
  const relative = normalizeRelative(relativePath).toLowerCase();
  if (!relative.endsWith(".instructions.md")) return false;
  return (
    relative.startsWith(".github/instructions/") ||
    relative.includes("/.github/instructions/")
  );
}

function parseCopilotFile(file: CollectedFile): MemoryEntry[] {
  if (isRepoWideFile(file.relativePath)) {
    return parseMarkdownFile({
      file,
      adapter: "copilot",
      fallbackCategory: "behavior",
      extraTags: ["copilot:repo-wide"],
      sourceSection: "copilot-instructions",
    });
  }

  const { data } = splitFrontmatter(file.content);
  const tags = copilotTags(data);
  const description = yamlString(data, "description");
  return parseMarkdownFile({
    file,
    adapter: "copilot",
    fallbackCategory: categoryFromInstruction(
      file.relativePath,
      description,
      tags,
    ),
    extraTags: tags,
    sourceSection: description ?? basenamePosix(file.relativePath),
  });
}

function copilotTags(data: Record<string, unknown>): string[] {
  const tags: string[] = [];
  const description = yamlString(data, "description");
  if (description) tags.push(`copilot:description:${description}`);
  for (const applyTo of yamlStringList(data, "applyTo")) {
    tags.push(`copilot:applyTo:${applyTo}`);
  }
  const excludeAgent = yamlString(data, "excludeAgent");
  if (excludeAgent) tags.push(`copilot:excludeAgent:${excludeAgent}`);
  return tags;
}

function categoryFromInstruction(
  relativePath: string,
  description: string | undefined,
  tags: string[],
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
    const haystack = `${description ?? ""} ${tags.join(" ")}`.toLowerCase();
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

function isRepoWide(entry: MemoryEntry): boolean {
  if (hasTag(entry, "copilot:repo-wide")) return true;
  if (applyToTags(entry).length > 0) return false;
  return entry.category === "profile" || entry.category === "behavior";
}

function applyToTags(entry: MemoryEntry): string[] {
  return (entry.tags ?? [])
    .filter((tag) => tag.startsWith("copilot:applyTo:"))
    .map((tag) => tag.slice("copilot:applyTo:".length));
}

function descriptionTag(entry: MemoryEntry): string | undefined {
  const tag = (entry.tags ?? []).find((item) =>
    item.startsWith("copilot:description:"),
  );
  return tag?.slice("copilot:description:".length);
}

interface InstructionGroup {
  slug: string;
  description: string;
  applyTo: string[];
  entries: MemoryEntry[];
}

function groupScoped(entries: MemoryEntry[]): InstructionGroup[] {
  const groups = new Map<string, InstructionGroup>();
  for (const entry of entries) {
    const applyTo = applyToTags(entry);
    const description =
      descriptionTag(entry) ??
      `${titleCase(entry.category)} memories converted by memory-bridge`;
    const key = `${entry.category}|${applyTo.join(",")}|${description}`;
    const existing = groups.get(key);
    if (existing) {
      existing.entries.push(entry);
      continue;
    }
    groups.set(key, {
      slug: slugify(`${entry.category}-${applyTo[0] ?? description}`),
      description,
      applyTo: applyTo.length > 0 ? applyTo : ["**"],
      entries: [entry],
    });
  }
  return [...groups.values()];
}

function renderRepoWide(entries: MemoryEntry[]): string {
  const lines = [
    "# Copilot instructions",
    "",
    "Repository instructions converted by memory-bridge.",
    "",
  ];
  if (entries.length === 0) {
    lines.push("- Follow existing project conventions.", "");
    return `${lines.join("\n")}\n`;
  }
  writeCategorized(lines, entries);
  return `${lines.join("\n")}\n`;
}

function renderScopedFile(group: InstructionGroup): string {
  const lines = [
    "---",
    `description: ${JSON.stringify(group.description)}`,
    `applyTo: ${group.applyTo.map(formatApplyTo).join(", ")}`,
    "---",
    "",
  ];
  writeEntries(lines, group.entries);
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function formatApplyTo(value: string): string {
  if (/[:#{}[\],&*?]|^\s|\s$/.test(value) || value.includes(",")) {
    return JSON.stringify(value);
  }
  return value;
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
