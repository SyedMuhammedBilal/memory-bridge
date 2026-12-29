import { isIsoDate, type MemoryCategory, type MemoryEntity } from "./schema.js";

export interface MarkdownBlock {
  headingPath: string[];
  section?: string;
  entity?: MemoryEntity;
  lines: string[];
}

const LEARNED_PREFIX =
  /^\s*(?:[-*+]\s+)?(?:\((?:learned\s+)?(\d{4}-\d{2}-\d{2})\)|\[(?:learned\s+)?(\d{4}-\d{2}-\d{2})\]|(?:learned(?:At)?[:\s]+)(\d{4}-\d{2}-\d{2}))\s*(?:\[via[^\]]+\]\s*)?/i;

const DATE_ONLY_PREFIX =
  /^\s*(?:[-*+]\s+)?(\d{4}-\d{2}-\d{2})\s*[:\-–]\s+/;

const ENTITY_HEADING =
  /^(?:entity[:\s]+)?([A-Za-z][A-Za-z0-9_-]*)\s*[:/]\s*(.+)$/;

export function extractLearnedDate(text: string): {
  learnedAt?: string;
  content: string;
} {
  const learned = text.match(LEARNED_PREFIX);
  if (learned) {
    const date = learned[1] ?? learned[2] ?? learned[3];
    if (date && isIsoDate(date)) {
      return {
        learnedAt: date,
        content: text.slice(learned[0].length).trim(),
      };
    }
  }
  const dated = text.match(DATE_ONLY_PREFIX);
  if (dated?.[1] && isIsoDate(dated[1])) {
    return {
      learnedAt: dated[1],
      content: text.slice(dated[0].length).trim(),
    };
  }
  return { content: stripBullet(text).trim() };
}

export function stripBullet(text: string): string {
  return text.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "");
}

export function isBullet(line: string): boolean {
  return /^\s*(?:[-*+]|\d+\.)\s+\S/.test(line);
}

export function headingLevel(line: string): number | undefined {
  const match = line.match(/^(#{1,6})\s+\S/);
  return match?.[1]?.length;
}

export function headingText(line: string): string {
  return line.replace(/^#{1,6}\s+/, "").trim();
}

export function parseEntityHeading(text: string): MemoryEntity | undefined {
  const trimmed = text.trim();
  const match = trimmed.match(ENTITY_HEADING);
  if (!match?.[1] || !match[2]) return undefined;
  const kind = match[1].trim();
  const name = match[2].trim();
  if (kind.length === 0 || name.length === 0) return undefined;
  const reserved = new Set([
    "profile",
    "user_profile",
    "behavior",
    "world",
    "workstream",
    "note",
    "notes",
    "memory",
    "memories",
  ]);
  if (reserved.has(kind.toLowerCase())) return undefined;
  return { kind, name };
}

export function categoryFromHeading(text: string): MemoryCategory | undefined {
  const key = text
    .trim()
    .toLowerCase()
    .replace(/[`*]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const aliases: Record<string, MemoryCategory> = {
    profile: "profile",
    user_profile: "profile",
    user: "profile",
    about: "profile",
    about_the_user: "profile",
    identity: "profile",
    preferences: "profile",
    behavior: "behavior",
    behaviours: "behavior",
    behaviors: "behavior",
    rules: "behavior",
    instructions: "behavior",
    conventions: "behavior",
    guidelines: "behavior",
    workflow: "behavior",
    workflows: "behavior",
    world: "world",
    context: "world",
    project: "world",
    projects: "world",
    people: "world",
    entities: "world",
    workstream: "workstream",
    workstreams: "workstream",
    work: "workstream",
    current_work: "workstream",
    status: "workstream",
    note: "note",
    notes: "note",
    memory: "note",
    memories: "note",
    durable_notes: "note",
    journal: "workstream",
    log: "workstream",
  };

  return aliases[key];
}

export function splitMarkdownBlocks(body: string): MarkdownBlock[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let headingPath: string[] = [];
  let current: MarkdownBlock = { headingPath: [], lines: [] };

  const pushCurrent = () => {
    if (current.lines.some((line) => line.trim() !== "")) {
      blocks.push(current);
    }
  };

  for (const line of lines) {
    const level = headingLevel(line);
    if (level !== undefined) {
      pushCurrent();
      const text = headingText(line);
      headingPath = headingPath.slice(0, level - 1);
      headingPath[level - 1] = text;
      headingPath = headingPath.filter((part) => part !== undefined);
      const entity = parseEntityHeading(text);
      current = {
        headingPath: [...headingPath],
        section: text,
        lines: [],
      };
      if (entity) current.entity = entity;
      continue;
    }
    current.lines.push(line);
  }
  pushCurrent();
  return blocks;
}

export function blockCategory(
  block: MarkdownBlock,
  fallback: MemoryCategory,
): MemoryCategory {
  for (let i = block.headingPath.length - 1; i >= 0; i -= 1) {
    const heading = block.headingPath[i];
    if (!heading) continue;
    const category = categoryFromHeading(heading);
    if (category) return category;
  }
  return fallback;
}

export function blockSection(block: MarkdownBlock): string | undefined {
  if (block.section && block.section.trim() !== "") return block.section;
  return block.headingPath[block.headingPath.length - 1];
}

export interface ParsedMarkdownItem {
  content: string;
  learnedAt?: string;
}

export function itemsFromBlock(block: MarkdownBlock): ParsedMarkdownItem[] {
  const items: ParsedMarkdownItem[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    const text = paragraph.join(" ").replace(/\s+/g, " ").trim();
    paragraph = [];
    if (text === "") return;
    const extracted = extractLearnedDate(text);
    if (extracted.content !== "") {
      const item: ParsedMarkdownItem = { content: extracted.content };
      if (extracted.learnedAt) item.learnedAt = extracted.learnedAt;
      items.push(item);
    }
  };

  for (const line of block.lines) {
    if (line.trim() === "") {
      flushParagraph();
      continue;
    }
    if (/^\s*<!--[\s\S]*-->\s*$/.test(line)) {
      flushParagraph();
      continue;
    }
    if (isBullet(line)) {
      flushParagraph();
      const extracted = extractLearnedDate(line);
      if (extracted.content !== "") {
        const item: ParsedMarkdownItem = { content: extracted.content };
        if (extracted.learnedAt) item.learnedAt = extracted.learnedAt;
        items.push(item);
      }
      continue;
    }
    if (line.trim().startsWith("```")) {
      paragraph.push(line.trim());
      continue;
    }
    paragraph.push(line.trim());
  }
  flushParagraph();
  return items;
}

export function isoDateFromUnknown(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match?.[1] && isIsoDate(match[1])) return match[1];
  return undefined;
}

export function formatLearnedPrefix(learnedAt: string | undefined): string {
  return learnedAt ? `(learned ${learnedAt}) ` : "";
}
