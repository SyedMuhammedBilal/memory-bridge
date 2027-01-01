import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { SKIP_DIRS } from "./collect.js";
const PATH_CHARS = /^[\w.@()[\]+/-]+$/;
const KNOWN_EXTENSION = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdc|yml|yaml|toml|sh|py|go|rs|rb|java|kt|swift|c|h|cpp|css|scss|html|sql|txt)$/i;
const FRAMEWORK_NAME = /^[A-Z][A-Za-z0-9]*\.js$/; // Node.js, Next.js
const SCRIPT_RUN = /\b(?:npm|pnpm|yarn)\s+run\s+([^\s`'",;()]+)/g;
/** Flags backticked repo paths and `run <script>` references that no longer exist. */
export async function lintReferences(inputPath, entries) {
    const absolute = path.resolve(inputPath);
    const root = (await stat(absolute)).isFile() ? path.dirname(absolute) : absolute;
    const scripts = await readScripts(root);
    let names;
    const findings = [];
    for (const entry of entries) {
        const ruleDir = path.resolve(root, path.dirname(entry.source?.path ?? "."));
        const report = (what) => {
            const excerpt = entry.content.replace(/\s+/g, " ").trim();
            findings.push({
                severity: "warn",
                code: "stale",
                message: `${what} referenced in: ${excerpt.length > 88 ? `${excerpt.slice(0, 87)}…` : excerpt}`,
                ids: [entry.id],
                content: entry.content,
                ...(entry.source ? { source: entry.source, sources: [entry.source] } : {}),
            });
        };
        for (const candidate of pathCandidates(entry.content)) {
            if (await exists(path.resolve(root, candidate)))
                continue;
            if (await exists(path.resolve(ruleDir, candidate)))
                continue;
            if (candidate.includes("/")) {
                // Skips `origin/main`, `and/or`: no extension, no trailing slash, unknown top folder.
                const first = candidate.replace(/^\.\//, "").split("/")[0] ?? "";
                const looksLikePath = candidate.endsWith("/") ||
                    KNOWN_EXTENSION.test(candidate) ||
                    (await exists(path.resolve(root, first)));
                if (!looksLikePath)
                    continue;
            }
            else {
                // A bare file name may live in any folder.
                names ??= await fileNames(root);
                if (names.has(candidate))
                    continue;
            }
            report(`Missing path "${candidate}"`);
        }
        if (!scripts)
            continue;
        const referenced = new Set([...entry.content.matchAll(SCRIPT_RUN)].map((match) => (match[1] ?? "").replace(/[.:!?]+$/, "")));
        for (const name of referenced) {
            if (!/^\w[\w:.-]*$/.test(name) || scripts.has(name))
                continue;
            report(`Missing package.json script "${name}"`);
        }
    }
    return findings;
}
function pathCandidates(content) {
    const candidates = new Set();
    for (const match of content.replace(/```/g, " ").matchAll(/`([^`]+)`/g)) {
        const token = (match[1] ?? "").replace(/(:\d+)+$|#L\d+.*$/, "");
        if (!PATH_CHARS.test(token) || token.includes("..."))
            continue;
        if (/YYYY|MM-DD/.test(token))
            continue; // date templates
        // Package scopes, CLI flags, absolute paths, and paths leaving the repo.
        if (/^[@\-/]/.test(token) || token.split("/").includes(".."))
            continue;
        // Build output and dependencies are absent from a fresh clone.
        if (token.split("/").some((part) => SKIP_DIRS.has(part)))
            continue;
        if (!token.includes("/")) {
            if (!KNOWN_EXTENSION.test(token) || FRAMEWORK_NAME.test(token))
                continue;
        }
        candidates.add(token);
    }
    return candidates;
}
async function readScripts(root) {
    try {
        const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
        return manifest.scripts ? new Set(Object.keys(manifest.scripts)) : undefined;
    }
    catch {
        return undefined; // No readable package.json: nothing to verify against.
    }
}
async function exists(target) {
    return stat(target).then(() => true, () => false);
}
async function fileNames(directory, names = new Set()) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (!entry.isDirectory())
            names.add(entry.name);
        else if (!SKIP_DIRS.has(entry.name)) {
            await fileNames(path.join(directory, entry.name), names);
        }
    }
    return names;
}
//# sourceMappingURL=lint-refs.js.map