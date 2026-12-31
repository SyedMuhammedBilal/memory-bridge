import { stat } from "node:fs/promises";
import path from "node:path";
import { dedupeKey } from "./ids.js";
import { pathExists } from "./io.js";
import { entryContradictionReason } from "./lint.js";
import { documentOf, loadMemory } from "./load.js";
import { normalizeDocument } from "./normalize.js";
import { getAdapter } from "./registry.js";
import { SCHEMA_VERSION, } from "./schema.js";
import { jaccardSimilarity, topicKey } from "./similarity.js";
export const SYNC_STRATEGIES = [
    "merge",
    "prefer-source",
    "prefer-target",
];
export function isSyncStrategy(value) {
    return SYNC_STRATEGIES.includes(value);
}
export async function syncMemory(options) {
    const strategy = options.strategy ?? "merge";
    const source = await loadMemory(options.source, options.from, "--from");
    const targetExists = await pathExists(options.target);
    const target = targetExists
        ? await loadMemory(options.target, options.to, "--to")
        : emptyTarget(options.target, options.to);
    const toName = options.to ?? target.adapter;
    const to = getAdapter(toName);
    const sourceDocument = documentOf(source);
    const targetDocument = documentOf(target);
    const merged = mergeDocuments(sourceDocument, targetDocument, strategy);
    const rendered = to.render(merged.document);
    const sourceKeys = new Set(source.normalized.document.entries.map((entry) => dedupeKey(entry.category, entry.content, entry.entity)));
    const targetKeys = new Set(target.normalized.document.entries.map((entry) => dedupeKey(entry.category, entry.content, entry.entity)));
    const resultKeys = new Set(merged.document.entries.map((entry) => dedupeKey(entry.category, entry.content, entry.entity)));
    let addedFromSource = 0;
    for (const key of sourceKeys) {
        if (!targetKeys.has(key) && resultKeys.has(key))
            addedFromSource += 1;
    }
    let keptFromTarget = 0;
    for (const key of targetKeys) {
        if (resultKeys.has(key))
            keptFromTarget += 1;
    }
    const result = {
        source: {
            adapter: source.adapter,
            path: source.path,
            total: source.normalized.document.entries.length,
        },
        target: {
            adapter: target.adapter,
            path: target.path,
            total: target.normalized.document.entries.length,
        },
        to: to.name,
        strategy,
        document: merged.document,
        files: rendered.files,
        addedFromSource,
        keptFromTarget,
        conflictsResolved: merged.conflictsResolved,
        duplicatesRemoved: merged.duplicatesRemoved,
    };
    if (options.failOnConflict) {
        result.conflicts = findSyncConflicts(sourceDocument, targetDocument, {
            sourcePath: source.path,
            targetPath: target.path,
            sourceIsFile: await pathIsFile(source.path),
            targetIsFile: targetExists ? await pathIsFile(target.path) : false,
        });
    }
    return result;
}
export function mergeDocuments(source, target, strategy) {
    if (strategy === "merge") {
        const normalized = normalizeDocument({
            schemaVersion: SCHEMA_VERSION,
            entries: [...source.entries, ...target.entries],
        });
        return {
            document: normalized.document,
            conflictsResolved: 0,
            duplicatesRemoved: countDuplicates(normalized.duplicates),
        };
    }
    const preferred = strategy === "prefer-source" ? source : target;
    const other = strategy === "prefer-source" ? target : source;
    const conflicts = findConflicts(preferred.entries, other.entries);
    const dropped = new Set(conflicts.map((pair) => pair.other.id));
    const keptOther = other.entries.filter((entry) => !dropped.has(entry.id));
    const combined = strategy === "prefer-source"
        ? [...preferred.entries, ...keptOther]
        : [...keptOther, ...preferred.entries];
    const normalized = normalizeDocument({
        schemaVersion: SCHEMA_VERSION,
        entries: combined,
    });
    return {
        document: normalized.document,
        conflictsResolved: conflicts.length,
        duplicatesRemoved: countDuplicates(normalized.duplicates),
    };
}
export function findSyncConflicts(source, target, roots) {
    const conflicts = [];
    const seen = new Set();
    const similar = findConflicts(source.entries, target.entries);
    for (const pair of similar) {
        const contradiction = entryContradictionReason(pair.preferred, pair.other);
        addConflict(conflicts, seen, pair.preferred, pair.other, contradiction ?? "edited or similar rule on the same topic", roots);
    }
    for (const left of source.entries) {
        for (const right of target.entries) {
            if (dedupeKey(left.category, left.content, left.entity) ===
                dedupeKey(right.category, right.content, right.entity)) {
                continue;
            }
            const reason = entryContradictionReason(left, right);
            if (!reason)
                continue;
            addConflict(conflicts, seen, left, right, reason, roots);
        }
    }
    return conflicts;
}
export function formatSyncConflicts(result) {
    const conflicts = result.conflicts ?? [];
    const lines = [
        `Sync ${result.source.path} (${result.source.adapter}) → ${result.target.path} (${result.to})`,
        `Strategy: ${result.strategy}`,
        `Conflicts: ${conflicts.length}`,
        "Refusing to write because --fail-on-conflict found conflicting rules.",
        "Review each pair, resolve the conflict, then re-run sync.",
        "",
    ];
    conflicts.forEach((conflict, index) => {
        lines.push(`Conflict ${index + 1}: ${conflict.reason}`);
        lines.push(`  source: ${formatConflictSide(conflict.source)}`);
        lines.push(`    ${conflict.source.content}`);
        lines.push(`  target: ${formatConflictSide(conflict.target)}`);
        lines.push(`    ${conflict.target.content}`);
        if (index < conflicts.length - 1)
            lines.push("");
    });
    return `${lines.join("\n")}\n`;
}
export function formatSync(result, dryRun) {
    const lines = [
        `Sync ${result.source.path} (${result.source.adapter}) → ${result.target.path} (${result.to})`,
        `Strategy: ${result.strategy}`,
        `Source entries: ${result.source.total}`,
        `Target entries: ${result.target.total}`,
        `Result entries: ${result.document.entries.length}`,
        `Added from source: ${result.addedFromSource}`,
        `Kept from target: ${result.keptFromTarget}`,
        `Conflicts resolved: ${result.conflictsResolved}`,
        `Duplicates removed: ${result.duplicatesRemoved}`,
    ];
    if (dryRun)
        lines.push("Dry run: no files written.");
    return `${lines.join("\n")}\n`;
}
export async function targetHasExistingFiles(targetPath, files) {
    if (!(await pathExists(targetPath)))
        return false;
    const info = await stat(targetPath);
    if (info.isFile())
        return true;
    for (const file of files) {
        if (await pathExists(path.join(targetPath, file.relativePath)))
            return true;
    }
    return false;
}
function emptyTarget(targetPath, to) {
    if (!to) {
        throw new Error(`Target path ${targetPath} does not exist. Pass --to <adapter> to create it.`);
    }
    getAdapter(to);
    return {
        adapter: to,
        path: targetPath,
        files: [],
        raw: { schemaVersion: SCHEMA_VERSION, entries: [] },
        normalized: {
            document: { schemaVersion: SCHEMA_VERSION, entries: [] },
            duplicates: [],
        },
    };
}
async function pathIsFile(targetPath) {
    try {
        return (await stat(targetPath)).isFile();
    }
    catch {
        return false;
    }
}
function addConflict(conflicts, seen, source, target, reason, roots) {
    const key = `${source.id}|${target.id}`;
    if (seen.has(key))
        return;
    seen.add(key);
    conflicts.push({
        reason,
        source: conflictSide(source, roots.sourcePath, roots.sourceIsFile === true),
        target: conflictSide(target, roots.targetPath, roots.targetIsFile === true),
    });
}
function conflictSide(entry, root, rootIsFile) {
    const relative = entry.source?.path;
    const filePath = relative
        ? rootIsFile
            ? root
            : path.join(root, relative)
        : root;
    const side = {
        id: entry.id,
        content: entry.content,
        path: filePath,
    };
    if (entry.source?.section)
        side.section = entry.source.section;
    return side;
}
function formatConflictSide(side) {
    return side.section ? `${side.path} # ${side.section}` : side.path;
}
function findConflicts(preferred, other) {
    const preferredKeys = new Set(preferred.map((entry) => dedupeKey(entry.category, entry.content, entry.entity)));
    const otherKeys = new Set(other.map((entry) => dedupeKey(entry.category, entry.content, entry.entity)));
    const unmatchedPreferred = preferred.filter((entry) => !otherKeys.has(dedupeKey(entry.category, entry.content, entry.entity)));
    const unmatchedOther = other.filter((entry) => !preferredKeys.has(dedupeKey(entry.category, entry.content, entry.entity)));
    const pairs = [];
    const usedOther = new Set();
    for (const left of unmatchedPreferred) {
        let best;
        for (const right of unmatchedOther) {
            if (usedOther.has(right.id))
                continue;
            if (topicKey(left.category, left.entity?.kind, left.entity?.name) !==
                topicKey(right.category, right.entity?.kind, right.entity?.name)) {
                continue;
            }
            const score = jaccardSimilarity(left.content, right.content);
            const threshold = left.entity || right.entity ? 0.28 : 0.55;
            if (score < threshold)
                continue;
            if (!best || score > best.score)
                best = { entry: right, score };
        }
        if (best) {
            usedOther.add(best.entry.id);
            pairs.push({ preferred: left, other: best.entry });
        }
    }
    return pairs;
}
function countDuplicates(groups) {
    return groups.reduce((sum, group) => sum + Math.max(0, group.ids.length - 1), 0);
}
//# sourceMappingURL=sync.js.map