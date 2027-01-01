import type { LintFinding } from "./lint.js";
import type { MemoryEntry } from "./schema.js";
/** Flags backticked repo paths and `run <script>` references that no longer exist. */
export declare function lintReferences(inputPath: string, entries: MemoryEntry[]): Promise<LintFinding[]>;
//# sourceMappingURL=lint-refs.d.ts.map