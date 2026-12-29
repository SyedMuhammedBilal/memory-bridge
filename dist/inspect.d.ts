import { countByCategory } from "./normalize.js";
import type { MemoryDocument } from "./schema.js";
export interface InspectResult {
    adapter: string;
    path: string;
    files: string[];
    document: MemoryDocument;
    counts: ReturnType<typeof countByCategory>;
    dated: number;
    duplicates: number;
    total: number;
}
export declare function inspectPath(inputPath: string, from?: string): Promise<InspectResult>;
export declare function formatInspect(result: InspectResult): string;
//# sourceMappingURL=inspect.d.ts.map