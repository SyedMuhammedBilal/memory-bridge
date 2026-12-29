import type { AdapterContext, DetectMatch } from "./adapter.js";
import { collectInput } from "./collect.js";
import { listAdapters } from "./registry.js";

export async function detectPath(inputPath: string): Promise<DetectMatch[]> {
  const context = await collectInput(inputPath);
  return detectContext(context);
}

export function detectContext(context: AdapterContext): DetectMatch[] {
  const matches: DetectMatch[] = [];
  for (const adapter of listAdapters()) {
    const match = adapter.detect(context);
    if (match) matches.push(match);
  }
  matches.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.adapter.localeCompare(b.adapter);
  });
  return matches;
}

export function pickAdapter(
  matches: DetectMatch[],
  flagName = "--from",
): DetectMatch {
  if (matches.length === 0) {
    throw new Error("No known memory formats detected.");
  }
  const best = matches[0];
  if (!best) {
    throw new Error("No known memory formats detected.");
  }
  const tied = matches.filter(
    (match) => Math.abs(match.confidence - best.confidence) < 0.001,
  );
  if (tied.length > 1) {
    const names = tied.map((match) => match.adapter).join(", ");
    throw new Error(
      `Multiple adapters matched equally (${names}). Pass ${flagName} to choose one.`,
    );
  }
  return best;
}
