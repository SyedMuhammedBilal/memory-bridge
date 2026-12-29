import type { AdapterContext, DetectMatch } from "./adapter.js";
export declare function detectPath(inputPath: string): Promise<DetectMatch[]>;
export declare function detectContext(context: AdapterContext): DetectMatch[];
export declare function pickAdapter(matches: DetectMatch[], flagName?: string): DetectMatch;
//# sourceMappingURL=detect.d.ts.map