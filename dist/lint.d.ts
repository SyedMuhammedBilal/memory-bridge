import type { DetectMatch } from "./adapter.js";
import type { MemoryDocument, MemorySource } from "./schema.js";
export type LintSeverity = "warn" | "info";
export type LintCode = "duplicate" | "near-duplicate" | "stale-relative" | "stale-age" | "contradiction" | "empty" | "vague" | "undated";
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
export declare function selectLintAdapters(matches: DetectMatch[]): string[];
//# sourceMappingURL=lint.d.ts.map