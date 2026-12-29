import { type NormalizeResult } from "./normalize.js";
import type { MemoryDocument } from "./schema.js";
export interface LoadedMemory {
    adapter: string;
    path: string;
    files: string[];
    raw: MemoryDocument;
    normalized: NormalizeResult;
}
export declare function loadMemory(inputPath: string, from?: string, flagName?: string): Promise<LoadedMemory>;
export declare function documentOf(loaded: LoadedMemory): MemoryDocument;
//# sourceMappingURL=load.d.ts.map