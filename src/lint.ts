import type { DetectMatch } from "./adapter.js";
import { collectInput } from "./collect.js";
import { detectContext, pickAdapter } from "./detect.js";
import { dedupeKey } from "./ids.js";
import { lintReferences } from "./lint-refs.js";
import { loadMemory } from "./load.js";
import { getAdapter } from "./registry.js";
import {
  isExactDuplicate,
  isNearDuplicate,
  jaccardSimilarity,
  tokenize,
  topicKey,
} from "./similarity.js";
import type { MemoryDocument, MemoryEntry, MemorySource } from "./schema.js";

export type LintSeverity = "warn" | "info";

export type LintCode =
  | "duplicate"
  | "near-duplicate"
  | "stale-relative"
  | "stale-age"
  | "stale"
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
  source?: MemorySource;
  sources?: MemorySource[];
}

export interface LintOptions {
  from?: string;
  staleDays?: number;
  now?: Date;
}

export interface LintResult {
  adapter: string;
  adapters: string[];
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
const NEGATIVE_GLOBAL =
  /\b(never|do not|don't|dont|avoid|disable|disabled|dislike|hate|no longer|stop)\b/gi;
const POSITIVE_GLOBAL =
  /\b(always|prefer|prefers|use|uses|like|likes|enable|enabled|must)\b/gi;
const PREFER = /\bprefers?\s+(.+)$/i;
const GENERIC_ADAPTERS = new Set(["markdown", "json"]);

type LintScopedEntry = MemoryEntry & { lintAdapter?: string };

function withLintAdapter(entry: MemoryEntry, adapter: string): MemoryEntry {
  return Object.assign(entry, { lintAdapter: adapter });
}

function lintAdapterKey(entry: MemoryEntry): string {
  return (entry as LintScopedEntry).lintAdapter ?? "";
}

export async function lintPath(
  inputPath: string,
  options: LintOptions = {},
): Promise<LintResult> {
  const loaded = await loadLintMemory(inputPath, options.from);
  const findings = [
    ...lintDocument(loaded.document, {
      now: options.now,
      staleDays: options.staleDays,
    }),
    ...(await lintReferences(inputPath, loaded.document.entries)),
  ];
  return {
    adapter: loaded.adapters.join(", "),
    adapters: loaded.adapters,
    path: loaded.path,
    files: loaded.files,
    total: loaded.document.entries.length,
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
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  findings.push(...findDuplicates(entries));
  findings.push(...findNearDuplicates(entries));
  findings.push(...findContradictions(entries));

  for (const entry of entries) {
    const content = entry.content.trim();
    if (content === "") {
      findings.push(
        withSources(
          {
            severity: "warn",
            code: "empty",
            message: "Entry content is empty.",
            ids: [entry.id],
          },
          byId,
        ),
      );
      continue;
    }
    if (isVague(content)) {
      findings.push(
        withSources(
          {
            severity: "info",
            code: "vague",
            message: `Entry is overly vague: ${truncate(content)}`,
            ids: [entry.id],
            content,
          },
          byId,
        ),
      );
    }
    if (!entry.learnedAt) {
      findings.push(
        withSources(
          {
            severity: "info",
            code: "undated",
            message: `Undated entry worth reviewing: ${truncate(content)}`,
            ids: [entry.id],
            content,
          },
          byId,
        ),
      );
    }

    const relative = matchRelative(content);
    if (relative) {
      if (!entry.learnedAt) {
        findings.push(
          withSources(
            {
              severity: "info",
              code: "stale-relative",
              message: `Time-bound phrase "${relative.label}" has no learned date: ${truncate(content)}`,
              ids: [entry.id],
              content,
            },
            byId,
          ),
        );
      } else {
        const age = daysBetween(entry.learnedAt, now);
        if (age >= relative.staleAfterDays) {
          findings.push(
            withSources(
              {
                severity: "warn",
                code: "stale-relative",
                message: `Stale time-bound fact ("${relative.label}") learned ${entry.learnedAt}: ${truncate(content)}`,
                ids: [entry.id],
                content,
              },
              byId,
            ),
          );
        }
      }
    }

    if (
      options.staleDays !== undefined &&
      entry.learnedAt &&
      daysBetween(entry.learnedAt, now) >= options.staleDays
    ) {
      findings.push(
        withSources(
          {
            severity: "warn",
            code: "stale-age",
            message: `Entry is at least ${options.staleDays} days old (learned ${entry.learnedAt}): ${truncate(content)}`,
            ids: [entry.id],
            content,
          },
          byId,
        ),
      );
    }
  }

  return findings.map((finding) => withSources(finding, byId));
}

export function formatLint(result: LintResult): string {
  const adapterLabel =
    result.adapters.length > 1 ? result.adapters.join(", ") : result.adapter;
  const lines = [
    `Lint ${result.path} (${adapterLabel})`,
    `Files: ${result.files.join(", ") || "(none)"}`,
    `Entries: ${result.total}`,
    `Findings: ${result.findings.length} (${result.counts.warn} warn, ${result.counts.info} info)`,
  ];
  if (result.adapters.length > 1) {
    lines.splice(
      1,
      0,
      `Adapters: ${result.adapters.join(", ")} (linted together because --from was omitted)`,
    );
  }
  if (result.findings.length === 0) {
    lines.push("No issues found.");
    return `${lines.join("\n")}\n`;
  }
  lines.push("");
  for (const finding of result.findings) {
    const location = formatFindingLocation(finding);
    lines.push(
      `[${finding.severity}] ${finding.code}: ${finding.message}${location}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

export async function loadLintMemory(
  inputPath: string,
  from?: string,
): Promise<{
  adapters: string[];
  path: string;
  files: string[];
  document: MemoryDocument;
}> {
  if (from) {
    const loaded = await loadMemory(inputPath, from);
    return {
      adapters: [loaded.adapter],
      path: loaded.path,
      files: loaded.files,
      document: loaded.raw,
    };
  }

  const context = await collectInput(inputPath);
  const matches = detectContext(context);
  const selected = selectLintAdapters(matches);
  if (selected.length <= 1) {
    const loaded = await loadMemory(inputPath, selected[0]);
    return {
      adapters: [loaded.adapter],
      path: loaded.path,
      files: loaded.files,
      document: loaded.raw,
    };
  }

  const files = new Set<string>();
  const entries: MemoryEntry[] = [];
  for (const adapterName of selected) {
    const adapter = getAdapter(adapterName);
    const parsed = adapter.parse(context);
    for (const entry of parsed.entries) {
      entries.push(withLintAdapter(entry, adapterName));
    }
    for (const file of adapter.detect(context)?.files ?? []) files.add(file);
  }
  return {
    adapters: selected,
    path: inputPath,
    files: [...files].sort((a, b) => a.localeCompare(b)),
    document: { schemaVersion: "1.0", entries },
  };
}

export function selectLintAdapters(matches: DetectMatch[]): string[] {
  if (matches.length === 0) {
    pickAdapter(matches);
  }
  const strong = matches.filter(
    (match) =>
      match.confidence >= 0.9 && !GENERIC_ADAPTERS.has(match.adapter),
  );
  const candidates = strong.length > 0 ? strong : matches.slice(0, 1);
  const selected: typeof candidates = [];
  for (const match of candidates) {
    const covered = selected.some((kept) =>
      match.files.every((file) => kept.files.includes(file)),
    );
    if (!covered) selected.push(match);
  }
  if (selected.length === 0) {
    const best = pickAdapter(matches);
    return [best.adapter];
  }
  return selected.map((match) => match.adapter);
}

function findDuplicates(entries: MemoryEntry[]): LintFinding[] {
  const groups = new Map<string, MemoryEntry[]>();
  for (const entry of entries) {
    const key = `${lintAdapterKey(entry)}\0${dedupeKey(entry.category, entry.content, entry.entity)}`;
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
      sources: uniqueSources(
        group
          .map((entry) => entry.source)
          .filter((source): source is MemorySource => source !== undefined),
      ),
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
      if (lintAdapterKey(left) !== lintAdapterKey(right)) continue;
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
        sources: uniqueSources(
          [left.source, right.source].filter(
            (source): source is MemorySource => source !== undefined,
          ),
        ),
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
      if (!sameContradictionScope(left, right)) continue;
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
        sources: uniqueSources(
          [left.source, right.source].filter(
            (source): source is MemorySource => source !== undefined,
          ),
        ),
      });
    }
  }
  return findings;
}

function sameContradictionScope(left: MemoryEntry, right: MemoryEntry): boolean {
  const leftEntity = entityScope(left);
  const rightEntity = entityScope(right);
  if (leftEntity && rightEntity && leftEntity !== rightEntity) return false;
  return true;
}

function entityScope(entry: MemoryEntry): string | undefined {
  if (!entry.entity) return undefined;
  return `${entry.entity.kind.trim().toLowerCase()}:${entry.entity.name.trim().toLowerCase()}`;
}

function contradictionReason(left: string, right: string): string | undefined {
  if (preferContradiction(left, right)) return "conflicting preference";
  if (negationContradiction(left, right)) return "conflicting negation";
  return undefined;
}

function preferContradiction(left: string, right: string): boolean {
  const leftPrefer = parsePrefer(left);
  const rightPrefer = parsePrefer(right);
  if (!leftPrefer || !rightPrefer) return false;
  if (leftPrefer.preferred === rightPrefer.preferred) return false;

  if (explicitPreferConflict(leftPrefer, rightPrefer)) return true;

  const leftSubject = subjectTokens(left, leftPrefer);
  const rightSubject = subjectTokens(right, rightPrefer);
  if (tokenOverlap(leftSubject, rightSubject) >= 1) return true;
  return jaccardSimilarity(left, right) >= 0.45;
}

interface PreferClause {
  preferred: string;
  over?: string;
}

function parsePrefer(content: string): PreferClause | undefined {
  const match = content.match(PREFER);
  const ending = match?.[1]?.trim();
  if (!ending) return undefined;
  const overSplit = ending.split(/\s+over\s+/i);
  const preferred = normalizePreferValue(overSplit[0] ?? "");
  if (preferred === "") return undefined;
  const over = overSplit[1] ? normalizePreferValue(overSplit[1]) : undefined;
  return over ? { preferred, over } : { preferred };
}

function normalizePreferValue(value: string): string {
  return value
    .replace(/[`"'.,;:!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function explicitPreferConflict(left: PreferClause, right: PreferClause): boolean {
  if (left.over && valuesOverlap(left.over, right.preferred)) return true;
  if (right.over && valuesOverlap(right.over, left.preferred)) return true;
  if (left.over && right.over) {
    return (
      valuesOverlap(left.preferred, right.over) &&
      valuesOverlap(right.preferred, left.over)
    );
  }
  return false;
}

function valuesOverlap(left: string, right: string): boolean {
  if (left === right) return true;
  const a = new Set(tokenize(left));
  const b = new Set(tokenize(right));
  if (a.size === 0 || b.size === 0) return left.includes(right) || right.includes(left);
  for (const token of a) {
    if (b.has(token)) return true;
  }
  return false;
}

function subjectTokens(content: string, prefer: PreferClause): string[] {
  const preferred = new Set([
    ...tokenize(prefer.preferred),
    ...(prefer.over ? tokenize(prefer.over) : []),
    "prefer",
    "prefers",
  ]);
  return tokenize(content).filter((token) => !preferred.has(token));
}

function tokenOverlap(left: string[], right: string[]): number {
  const rightSet = new Set(right);
  let count = 0;
  for (const token of new Set(left)) {
    if (rightSet.has(token)) count += 1;
  }
  return count;
}

function negationContradiction(left: string, right: string): boolean {
  const leftClauses = polarityClauses(left);
  const rightClauses = polarityClauses(right);
  for (const leftClause of leftClauses) {
    for (const rightClause of rightClauses) {
      if (!oppositePolarity(leftClause.polarity, rightClause.polarity)) continue;
      if (subjectsAlign(leftClause.text, rightClause.text)) return true;
    }
  }
  return false;
}

function polarityClauses(
  content: string,
): Array<{ text: string; polarity: "neg" | "pos" }> {
  return content
    .split(/(?<=[.;!?])\s+|\n+/)
    .map((clause) => clause.trim())
    .filter(Boolean)
    .flatMap((clause) => splitMixedNotClause(clause))
    .flatMap((clause) => {
      const polarity = clause.polarity ?? clausePolarity(clause.text);
      return polarity ? [{ text: clause.text, polarity }] : [];
    });
}

function splitMixedNotClause(
  clause: string,
): Array<{ text: string; polarity?: "neg" | "pos" }> {
  const mixed = clause.match(/^(.*?)(?:,\s*|\s+)not\s+(.+)$/i);
  if (!mixed?.[1] || !mixed[2] || NEGATIVE.test(mixed[1])) {
    return [{ text: clause }];
  }
  return [
    { text: mixed[1].trim(), polarity: "pos" },
    { text: mixed[2].trim(), polarity: "neg" },
  ];
}

function clausePolarity(clause: string): "neg" | "pos" | undefined {
  if (NEGATIVE.test(clause)) return "neg";
  if (POSITIVE.test(clause)) return "pos";
  return undefined;
}

function oppositePolarity(
  left: "neg" | "pos",
  right: "neg" | "pos",
): boolean {
  return left !== right;
}

function subjectsAlign(left: string, right: string): boolean {
  const strippedLeft = stripPolarity(left);
  const strippedRight = stripPolarity(right);
  if (jaccardSimilarity(strippedLeft, strippedRight) >= 0.4) return true;
  const leftTokens = tokenize(strippedLeft);
  const rightTokens = tokenize(strippedRight);
  if (leftTokens.length === 0 || rightTokens.length === 0) return false;
  const [small, large] =
    leftTokens.length <= rightTokens.length
      ? [leftTokens, rightTokens]
      : [rightTokens, leftTokens];
  const largeSet = new Set(large);
  return small.every((token) => largeSet.has(token));
}

function stripPolarity(content: string): string {
  return content
    .replace(NEGATIVE_GLOBAL, " ")
    .replace(POSITIVE_GLOBAL, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isPlaceholderNoise(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed === "") return true;
  return VAGUE_EXACT.test(trimmed) || /^\(none\)$/i.test(trimmed);
}

export function entriesContradict(left: MemoryEntry, right: MemoryEntry): boolean {
  return entryContradictionReason(left, right) !== undefined;
}

export function entryContradictionReason(
  left: MemoryEntry,
  right: MemoryEntry,
): string | undefined {
  if (!sameContradictionScope(left, right)) return undefined;
  return contradictionReason(left.content, right.content);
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

function withSources(
  finding: LintFinding,
  byId: Map<string, MemoryEntry>,
): LintFinding {
  if (finding.sources && finding.sources.length > 0) {
    return { ...finding, source: finding.source ?? finding.sources[0] };
  }
  const sources = finding.ids
    .map((id) => byId.get(id)?.source)
    .filter((source): source is MemorySource => source !== undefined);
  if (sources.length === 0) return finding;
  const unique = uniqueSources(sources);
  return {
    ...finding,
    source: unique[0],
    sources: unique,
  };
}

function uniqueSources(sources: MemorySource[]): MemorySource[] {
  const seen = new Set<string>();
  const unique: MemorySource[] = [];
  for (const source of sources) {
    const key = `${source.adapter}|${source.path}|${source.section ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(source);
  }
  return unique;
}

function formatFindingLocation(finding: LintFinding): string {
  const sources = finding.sources ?? (finding.source ? [finding.source] : []);
  if (sources.length === 0) return "";
  const labels = sources.map((source) =>
    source.section ? `${source.path} # ${source.section}` : source.path,
  );
  return ` [${labels.join("; ")}]`;
}

export type LintFormat = "text" | "json" | "github";

export function isLintFormat(value: string): value is LintFormat {
  return value === "text" || value === "json" || value === "github";
}

export function formatLintGithub(result: LintResult): string {
  if (result.findings.length === 0) {
    return "";
  }
  const lines: string[] = [];
  for (const finding of result.findings) {
    const command = finding.severity === "warn" ? "warning" : "notice";
    const file = finding.source?.path ?? finding.sources?.[0]?.path;
    const title = escapeGithubProperty(finding.code);
    const message = escapeGithubData(finding.message);
    if (file) {
      lines.push(
        `::${command} file=${escapeGithubProperty(file)},title=${title}::${message}`,
      );
    } else {
      lines.push(`::${command} title=${title}::${message}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

export function escapeGithubData(value: string): string {
  return value
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A");
}

export function escapeGithubProperty(value: string): string {
  return escapeGithubData(value)
    .replace(/:/g, "%3A")
    .replace(/,/g, "%2C");
}
