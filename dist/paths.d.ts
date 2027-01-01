export declare function toPosix(filePath: string): string;
export declare function normalizeRelative(filePath: string): string;
export declare function basenamePosix(filePath: string): string;
/** Generic README.md files document a folder; they are not memory stores. */
export declare function isGenericReadme(filePath: string): boolean;
export declare function dirnamePosix(filePath: string): string;
export declare function matchFilePattern(relativePath: string, pattern: string): boolean;
export declare function matchesAnyPattern(relativePath: string, patterns: string[]): boolean;
export declare function slugify(value: string): string;
//# sourceMappingURL=paths.d.ts.map