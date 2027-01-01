import type { DetectMatch } from "./adapter.js";
import type { MemoryDocument, MemoryEntry, MemorySource } from "./schema.js";
export type LintSeverity = "warn" | "info";
export type LintCode = "duplicate" | "near-duplicate" | "stale-relative" | "stale-age" | "stale" | "contradiction" | "empty" | "vague" | "undated";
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
    counts: {
        warn: number;
        info: number;
    };
}
export declare function lintPath(inputPath: string, options?: LintOptions): Promise<LintResult>;
export declare function lintDocument(document: MemoryDocument, options?: {
    now?: Date;
    staleDays?: number;
}): LintFinding[];
export declare function formatLint(result: LintResult): string;
export declare function loadLintMemory(inputPath: string, from?: string): Promise<{
    adapters: string[];
    path: string;
    files: string[];
    document: MemoryDocument;
}>;
export declare function selectLintAdapters(matches: DetectMatch[]): string[];
export declare function isPlaceholderNoise(content: string): boolean;
export declare function entriesContradict(left: MemoryEntry, right: MemoryEntry): boolean;
export declare function entryContradictionReason(left: MemoryEntry, right: MemoryEntry): string | undefined;
export type LintFormat = "text" | "json" | "github";
export declare function isLintFormat(value: string): value is LintFormat;
export declare function formatLintGithub(result: LintResult): string;
export declare function escapeGithubData(value: string): string;
export declare function escapeGithubProperty(value: string): string;
//# sourceMappingURL=lint.d.ts.map