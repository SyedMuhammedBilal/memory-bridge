import { type LintFinding, type LintResult } from "./lint.js";
import { type MemorySource } from "./schema.js";
export type LintFixKind = "collapse-duplicate" | "collapse-near-duplicate" | "strip-placeholder";
export interface LintFixAction {
    kind: LintFixKind;
    keptId?: string;
    droppedIds: string[];
    content?: string;
    learnedAt?: string;
    source?: MemorySource;
}
export interface LintFixFile {
    relativePath: string;
    content: string;
}
export interface LintFixResult extends LintResult {
    dryRun: boolean;
    written: boolean;
    fixes: LintFixAction[];
    filesChanged: LintFixFile[];
    remaining: LintFinding[];
}
export interface LintFixOptions {
    from?: string;
    staleDays?: number;
    now?: Date;
    dryRun?: boolean;
    force?: boolean;
}
export declare function lintFixPath(inputPath: string, options?: LintFixOptions): Promise<LintFixResult>;
export declare function formatLintFix(result: LintFixResult): string;
//# sourceMappingURL=lint-fix.d.ts.map