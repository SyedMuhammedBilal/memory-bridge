import type { AdapterContext, CollectedFile } from "./adapter.js";
export declare const SKIP_DIRS: Set<string>;
export declare function collectInput(inputPath: string): Promise<AdapterContext>;
export declare function contextForFiles(inputPath: string, files: CollectedFile[]): AdapterContext;
export declare function displayPath(rootPath: string, relativePath: string): string;
/** True when the user pointed at one file, not a directory scan. */
export declare function isDirectFileTarget(context: AdapterContext, file: CollectedFile): boolean;
//# sourceMappingURL=collect.d.ts.map