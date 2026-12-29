import { dedupeKey } from "./ids.js";
import { loadMemory } from "./load.js";
import {
  isExactDuplicate,
  isNearDuplicate,
  jaccardSimilarity,
  topicKey,
} from "./similarity.js";
import type { MemoryDocument, MemoryEntry } from "./schema.js";

export type LintSeverity = "warn" | "info";

export type LintCode =
  | "duplicate"
  | "near-duplicate"
  | "stale-relative"
  | "stale-age"
  | "contradiction"
  | "empty"
  | "vague"
  | "undated";

export interface LintFinding {
  severity: LintSeverity;
  code: LintCode;
  message: string;
  ids: string[];
  content?: string;
}

export interface LintOptions {
  from?: string;
  staleDays?: number;
  now?: Date;
}

export interface LintResult {
  adapter: string;
  path: string;
  files: string[];
  total: number;
  findings: LintFinding[];
  counts: { warn: number; info: number };
}

const RELATIVE_PATTERNS: Array<{
  pattern: RegExp;
  label: string;
  staleAfterDays: number;
}> = [
  { pattern: /\b(today|tonight|this morning|this afternoon|this evening)\b/i, label: "today", staleAfterDays: 1 },
  { pattern: /\btomorrow\b/i, label: "tomorrow", staleAfterDays: 2 },
  { pattern: /\byesterday\b/i, label: "yesterday", staleAfterDays: 1 },
  {
    pattern:
      /\bthis\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|weekend)\b/i,
    label: "this week/day",
    staleAfterDays: 7,
  },
  {
    pattern:
      /\bnext\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)\b/i,
    label: "next week/day",
    staleAfterDays: 8,
  },
  { pattern: /\blast\s+(week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i, label: "last week/day", staleAfterDays: 1 },
  { pattern: /\bupcoming(\s+\w+)?\b/i, label: "upcoming", staleAfterDays: 14 },
  { pattern: /\bsoon\b/i, label: "soon", staleAfterDays: 14 },
];

const VAGUE_EXACT =
  /^(todo|tbd|misc|n\/a|none|stuff|things?|notes?|remember this|see notes|as discussed|handle it|fix later|do the thing)\.?$/i;

const NEGATIVE =
  /\b(never|do not|don't|dont|avoid|disable|disabled|dislike|hate|no longer|stop)\b/i;
const POSITIVE =
  /\b(always|prefer|prefers|use|uses|like|likes|enable|enabled|must)\b/i;
const PREFER = /\bprefers?\s+(.+)$/i;

export async function lintPath(
  inputPath: string,
  options: LintOptions = {},
): Promise<LintResult> {
  const loaded = await loadMemory(inputPath, options.from);
  const findings = lintDocument(loaded.raw, {
    now: options.now,
    staleDays: options.staleDays,
  });
  return {
    adapter: loaded.adapter,
    path: loaded.path,
    files: loaded.files,
    total: loaded.raw.entries.length,
    findings,
    counts: {
      warn: findings.filter((finding) => finding.severity === "warn").length,
      info: findings.filter((finding) => finding.severity === "info").length,
    },
  };
}

export function lintDocument(
  document: MemoryDocument,
  options: { now?: Date; staleDays?: number } = {},
): LintFinding[] {
  const now = options.now ?? new Date();
  const findings: LintFinding[] = [];
  const entries = document.entries;

  findings.push(...findDuplicates(entries));
  findings.push(...findNearDuplicates(entries));
  findings.push(...findContradictions(entries));

  for (const entry of entries) {
    const content = entry.content.trim();
    if (content === "") {
      findings.push({
        severity: "warn",
        code: "empty",
        message: "Entry content is empty.",
        ids: [entry.id],
      });
      continue;
    }
    if (isVague(content)) {
      findings.push({
        severity: "info",
        code: "vague",
        message: `Entry is overly vague: ${truncate(content)}`,
        ids: [entry.id],
        content,
      });
    }
    if (!entry.learnedAt) {
      findings.push({
        severity: "info",
        code: "undated",
        message: `Undated entry worth reviewing: ${truncate(content)}`,
        ids: [entry.id],
        content,
      });
    }

    const relative = matchRelative(content);
    if (relative) {
      if (!entry.learnedAt) {
        findings.push({
          severity: "info",
          code: "stale-relative",
          message: `Time-bound phrase "${relative.label}" has no learned date: ${truncate(content)}`,
          ids: [entry.id],
          content,
        });
      } else {
        const age = daysBetween(entry.learnedAt, now);
        if (age >= relative.staleAfterDays) {
          findings.push({
            severity: "warn",
            code: "stale-relative",
            message: `Stale time-bound fact ("${relative.label}") learned ${entry.learnedAt}: ${truncate(content)}`,
            ids: [entry.id],
            content,
          });
        }
      }
    }

    if (
      options.staleDays !== undefined &&
      entry.learnedAt &&
      daysBetween(entry.learnedAt, now) > options.staleDays
    ) {
      findings.push({
        severity: "warn",
        code: "stale-age",
        message: `Entry is older than ${options.staleDays} days (learned ${entry.learnedAt}): ${truncate(content)}`,
        ids: [entry.id],
        content,
      });
    }
  }

  return findings;
}

export function formatLint(result: LintResult): string {
  const lines = [
    `Lint ${result.path} (${result.adapter})`,
    `Files: ${result.files.join(", ") || "(none)"}`,
    `Entries: ${result.total}`,
    `Findings: ${result.findings.length} (${result.counts.warn} warn, ${result.counts.info} info)`,
  ];
  if (result.findings.length === 0) {
    lines.push("No issues found.");
    return `${lines.join("\n")}\n`;
  }
  lines.push("");
  for (const finding of result.findings) {
    lines.push(
      `[${finding.severity}] ${finding.code}: ${finding.message}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

function findDuplicates(entries: MemoryEntry[]): LintFinding[] {
  const groups = new Map<string, MemoryEntry[]>();
  for (const entry of entries) {
    const key = dedupeKey(entry.category, entry.content, entry.entity);
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  const findings: LintFinding[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const first = group[0];
    if (!first) continue;
    findings.push({
      severity: "warn",
      code: "duplicate",
      message: `Exact duplicate entries (${group.length}): ${truncate(first.content)}`,
      ids: group.map((entry) => entry.id),
      content: first.content,
    });
  }
  return findings;
}

function findNearDuplicates(entries: MemoryEntry[]): LintFinding[] {
  const findings: LintFinding[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < entries.length; i += 1) {
    const left = entries[i];
    if (!left) continue;
    for (let j = i + 1; j < entries.length; j += 1) {
      const right = entries[j];
      if (!right) continue;
      if (left.category !== right.category) continue;
      if (
        topicKey(left.category, left.entity?.kind, left.entity?.name) !==
        topicKey(right.category, right.entity?.kind, right.entity?.name)
      ) {
        continue;
      }
      if (isExactDuplicate(left.content, right.content)) continue;
      if (!isNearDuplicate(left.content, right.content)) continue;
      const pairKey = [left.id, right.id].sort().join("|");
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      findings.push({
        severity: "warn",
        code: "near-duplicate",
        message: `Near-duplicate entries: "${truncate(left.content)}" ≈ "${truncate(right.content)}"`,
        ids: [left.id, right.id],
      });
    }
  }
  return findings;
}

function findContradictions(entries: MemoryEntry[]): LintFinding[] {
  const findings: LintFinding[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < entries.length; i += 1) {
    const left = entries[i];
    if (!left) continue;
    for (let j = i + 1; j < entries.length; j += 1) {
      const right = entries[j];
      if (!right) continue;
      if (
        topicKey(left.category, left.entity?.kind, left.entity?.name) !==
        topicKey(right.category, right.entity?.kind, right.entity?.name)
      ) {
        continue;
      }
      const reason = contradictionReason(left.content, right.content);
      if (!reason) continue;
      const pairKey = [left.id, right.id].sort().join("|");
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      findings.push({
        severity: "warn",
        code: "contradiction",
        message: `Potential contradiction (${reason}): "${truncate(left.content)}" vs "${truncate(right.content)}"`,
        ids: [left.id, right.id],
      });
    }
  }
  return findings;
}

function contradictionReason(left: string, right: string): string | undefined {
  const leftPrefer = left.match(PREFER)?.[1]?.trim().toLowerCase();
  const rightPrefer = right.match(PREFER)?.[1]?.trim().toLowerCase();
  if (leftPrefer && rightPrefer && leftPrefer !== rightPrefer) {
    return "conflicting preference";
  }

  const leftNeg = NEGATIVE.test(left);
  const rightNeg = NEGATIVE.test(right);
  const leftPos = POSITIVE.test(left);
  const rightPos = POSITIVE.test(right);
  if ((leftNeg && rightPos && !rightNeg) || (rightNeg && leftPos && !leftNeg)) {
    if (jaccardSimilarity(stripPolarity(left), stripPolarity(right)) >= 0.4) {
      return "conflicting negation";
    }
  }
  return undefined;
}

function stripPolarity(content: string): string {
  return content
    .replace(NEGATIVE, " ")
    .replace(POSITIVE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isVague(content: string): boolean {
  if (VAGUE_EXACT.test(content)) return true;
  const words = content.split(/\s+/).filter(Boolean);
  return content.length < 16 || words.length <= 2;
}

function matchRelative(
  content: string,
): { label: string; staleAfterDays: number } | undefined {
  for (const item of RELATIVE_PATTERNS) {
    if (item.pattern.test(content)) {
      return { label: item.label, staleAfterDays: item.staleAfterDays };
    }
  }
  return undefined;
}

function daysBetween(isoDate: string, now: Date): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return 0;
  const then = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.floor((today - then) / 86_400_000);
}

function truncate(content: string, max = 88): string {
  const compact = content.replace(/\s+/g, " ").trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max - 1)}…`;
}
