export interface FrontmatterResult {
    data: Record<string, unknown>;
    body: string;
    raw: string;
}
export declare function splitFrontmatter(text: string): FrontmatterResult;
export declare function renderFrontmatter(data: Record<string, unknown>): string;
export declare function yamlString(data: Record<string, unknown>, key: string): string | undefined;
export declare function yamlBoolean(data: Record<string, unknown>, key: string): boolean | undefined;
export declare function yamlStringList(data: Record<string, unknown>, key: string): string[];
//# sourceMappingURL=yaml.d.ts.map