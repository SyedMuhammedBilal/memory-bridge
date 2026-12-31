#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { convertMemory } from "./convert.js";
import { detectPath } from "./detect.js";
import { diffPaths, formatDiff } from "./diff.js";
import { formatInspect, inspectPath } from "./inspect.js";
import { formatDryRun, writeRenderedFiles } from "./io.js";
import { formatLint, formatLintGithub, isLintFormat, lintPath, } from "./lint.js";
import { formatLintFix, lintFixPath } from "./lint-fix.js";
import { listAdapters } from "./registry.js";
import { formatSync, formatSyncConflicts, isSyncStrategy, syncMemory, targetHasExistingFiles, } from "./sync.js";
const VERSION = readPackageVersion();
const HELP = `membridge — convert durable AI agent memory across ecosystems
(alias: memory-bridge)

Usage:
  membridge detect <path>
  membridge inspect <path> [--from <adapter>] [--json]
  membridge convert --from <adapter> --to <adapter> --input <path> [--output <path>] [--dry-run] [--force] [--json]
  membridge diff --left <path> --right <path> [--left-from <adapter>] [--right-from <adapter>] [--json]
  membridge sync --source <path> --target <path> [--from <adapter>] [--to <adapter>] [--strategy merge|prefer-source|prefer-target] [--fail-on-conflict] [--dry-run] [--force] [--json]
  membridge lint <path> [--from <adapter>] [--stale-days <n>] [--strict] [--fix] [--dry-run] [--force] [--json] [--format text|json|github]
  membridge list-adapters
  membridge --help
  membridge --version

Adapters: json, mem0, claude-code, cursor, copilot, windsurf, cline, antigravity, codex, openclaw, grok-bot, markdown

lint notes:
  Findings include each entry's source file and section.
  If --from is omitted and several tool formats are present (for example CLAUDE.md and AGENTS.md), lint reads all of them.
  Identical rules that exist in different tools after sync are not reported as duplicates; repeats inside one tool still are.
  --stale-days must be a non-negative integer. An entry is stale when its age is greater than or equal to that value.
  --strict exits 1 when lint reports any warning. Info findings do not change the exit code.
  --json is an alias for --format json. --format github emits GitHub Actions workflow commands.
  --fix collapses exact/near duplicates and strips placeholder noise. Preview with --dry-run; writing requires --force.

sync notes:
  --fail-on-conflict stops before writing when source and target contain conflicting rules.
  Conflicting pairs are printed for human review, including file paths, sections, reasons, and both rule contents.
  --fail-on-conflict still refuses to write when --force is also passed. Exit code is 1 on conflict and 0 when no conflicts exist.
  Without --fail-on-conflict, merge, prefer-source, and prefer-target keep their existing behavior.
`;
async function main() {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.flags.help || parsed.command === "help" || parsed.command === undefined) {
        if (parsed.flags.version) {
            process.stdout.write(`${VERSION}\n`);
            return;
        }
        process.stdout.write(HELP);
        if (parsed.command === undefined && !parsed.flags.help && !parsed.flags.version) {
            process.exitCode = 1;
        }
        return;
    }
    if (parsed.flags.version || parsed.command === "version") {
        process.stdout.write(`${VERSION}\n`);
        return;
    }
    switch (parsed.command) {
        case "detect":
            await runDetect(parsed);
            return;
        case "inspect":
            await runInspect(parsed);
            return;
        case "convert":
            await runConvert(parsed);
            return;
        case "diff":
            await runDiff(parsed);
            return;
        case "sync":
            await runSync(parsed);
            return;
        case "lint":
            await runLint(parsed);
            return;
        case "list-adapters":
            runListAdapters(parsed);
            return;
        default:
            throw new Error(`Unknown command "${parsed.command}". Run membridge --help.`);
    }
}
async function runDetect(parsed) {
    const target = parsed.positionals[0];
    if (!target)
        throw new Error("detect requires a <path>.");
    const matches = await detectPath(target);
    if (parsed.flags.json) {
        process.stdout.write(`${JSON.stringify({ path: target, matches }, null, 2)}\n`);
        return;
    }
    if (matches.length === 0) {
        process.stdout.write(`No known memory formats detected in ${target}.\n`);
        return;
    }
    const lines = [`Detected formats in ${target}:`];
    for (const match of matches) {
        lines.push(`- ${match.adapter} (${Math.round(match.confidence * 100)}%): ${match.reason}`);
        lines.push(`    files: ${match.files.join(", ")}`);
    }
    process.stdout.write(`${lines.join("\n")}\n`);
}
async function runInspect(parsed) {
    const target = parsed.positionals[0];
    if (!target)
        throw new Error("inspect requires a <path>.");
    const from = stringFlag(parsed, "from");
    const result = await inspectPath(target, from);
    if (parsed.flags.json) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
    }
    process.stdout.write(formatInspect(result));
}
async function runConvert(parsed) {
    const to = stringFlag(parsed, "to");
    const input = stringFlag(parsed, "input") ?? parsed.positionals[0];
    const from = stringFlag(parsed, "from");
    const output = stringFlag(parsed, "output");
    if (!to)
        throw new Error("convert requires --to <adapter>.");
    if (!input)
        throw new Error("convert requires --input <path>.");
    const result = await convertMemory({ from, to, input });
    const dryRun = Boolean(parsed.flags["dry-run"]);
    const force = Boolean(parsed.flags.force);
    const asJson = Boolean(parsed.flags.json);
    if (asJson) {
        process.stdout.write(`${JSON.stringify({
            from: result.from,
            to: result.to,
            input: result.input,
            dryRun,
            duplicatesRemoved: result.duplicatesRemoved,
            document: result.document,
            files: result.files,
        }, null, 2)}\n`);
        if (!dryRun && output) {
            await writeRenderedFiles({
                outputPath: output,
                files: result.files,
                force,
            });
        }
        return;
    }
    if (dryRun || !output) {
        process.stdout.write(`Convert ${result.from} → ${result.to} (${result.document.entries.length} entries)\n`);
        process.stdout.write(formatDryRun(result.files));
        if (!dryRun && !output) {
            process.stderr.write("No --output path given; printed a preview. Re-run with --output <path> to write files.\n");
        }
        return;
    }
    const written = await writeRenderedFiles({
        outputPath: output,
        files: result.files,
        force,
    });
    process.stdout.write(`Wrote ${written.length} file(s) for ${result.from} → ${result.to}:\n${written
        .map((file) => `- ${file}`)
        .join("\n")}\n`);
}
async function runDiff(parsed) {
    const left = stringFlag(parsed, "left") ?? parsed.positionals[0];
    const right = stringFlag(parsed, "right") ?? parsed.positionals[1];
    if (!left)
        throw new Error("diff requires --left <path>.");
    if (!right)
        throw new Error("diff requires --right <path>.");
    const result = await diffPaths({
        left,
        right,
        leftFrom: stringFlag(parsed, "left-from"),
        rightFrom: stringFlag(parsed, "right-from"),
    });
    if (parsed.flags.json) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
    }
    process.stdout.write(formatDiff(result));
}
async function runSync(parsed) {
    const source = stringFlag(parsed, "source") ?? parsed.positionals[0];
    const target = stringFlag(parsed, "target") ?? parsed.positionals[1];
    if (!source)
        throw new Error("sync requires --source <path>.");
    if (!target)
        throw new Error("sync requires --target <path>.");
    const strategyFlag = stringFlag(parsed, "strategy") ?? "merge";
    if (!isSyncStrategy(strategyFlag)) {
        throw new Error(`Unknown sync strategy "${strategyFlag}". Use merge, prefer-source, or prefer-target.`);
    }
    const failOnConflict = Boolean(parsed.flags["fail-on-conflict"]);
    const result = await syncMemory({
        source,
        target,
        from: stringFlag(parsed, "from"),
        to: stringFlag(parsed, "to"),
        strategy: strategyFlag,
        failOnConflict,
    });
    const dryRun = Boolean(parsed.flags["dry-run"]);
    const force = Boolean(parsed.flags.force);
    const asJson = Boolean(parsed.flags.json);
    const conflicts = result.conflicts ?? [];
    if (failOnConflict && conflicts.length > 0) {
        if (asJson) {
            process.stdout.write(`${JSON.stringify({
                ...result,
                dryRun,
                failOnConflict: true,
            }, null, 2)}\n`);
        }
        else {
            process.stdout.write(formatSyncConflicts(result));
        }
        process.exitCode = 1;
        return;
    }
    const exists = await targetHasExistingFiles(target, result.files);
    if (!dryRun && exists && !force) {
        throw new Error(`Refusing to overwrite existing files in ${target}. Pass --dry-run to preview or --force to replace them.`);
    }
    if (asJson) {
        process.stdout.write(`${JSON.stringify({
            ...result,
            dryRun,
        }, null, 2)}\n`);
    }
    else {
        process.stdout.write(formatSync(result, dryRun));
        if (dryRun) {
            process.stdout.write(formatDryRun(result.files));
        }
    }
    if (dryRun)
        return;
    const written = await writeRenderedFiles({
        outputPath: target,
        files: result.files,
        force: force || !exists,
    });
    if (!asJson) {
        process.stdout.write(`Wrote ${written.length} file(s) to ${target}:\n${written
            .map((file) => `- ${file}`)
            .join("\n")}\n`);
    }
}
async function runLint(parsed) {
    const target = parsed.positionals[0];
    if (!target)
        throw new Error("lint requires a <path>.");
    const staleDays = parseStaleDays(parsed);
    const format = resolveLintFormat(parsed);
    const from = stringFlag(parsed, "from");
    if (parsed.flags.fix) {
        const result = await lintFixPath(target, {
            from,
            staleDays,
            dryRun: Boolean(parsed.flags["dry-run"]),
            force: Boolean(parsed.flags.force),
        });
        writeLintOutput(format, result, () => formatLintFix(result));
        if (parsed.flags.strict && result.remaining.some((finding) => finding.severity === "warn")) {
            process.exitCode = 1;
        }
        return;
    }
    const result = await lintPath(target, { from, staleDays });
    writeLintOutput(format, result, () => formatLint(result));
    if (parsed.flags.strict && result.counts.warn > 0) {
        process.exitCode = 1;
    }
}
function writeLintOutput(format, result, text) {
    if (format === "json") {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return;
    }
    if (format === "github") {
        process.stdout.write(formatLintGithub({
            adapter: "",
            adapters: [],
            path: "",
            files: [],
            total: 0,
            findings: result.findings,
            counts: { warn: 0, info: 0 },
        }));
        return;
    }
    process.stdout.write(text());
}
function resolveLintFormat(parsed) {
    const raw = stringFlag(parsed, "format");
    if (raw !== undefined) {
        if (!isLintFormat(raw)) {
            throw new Error(`Unknown --format "${raw}". Use text, json, or github.`);
        }
        return raw;
    }
    if (parsed.flags.format === true) {
        throw new Error("--format requires a value: text, json, or github.");
    }
    if (parsed.flags.json)
        return "json";
    return "text";
}
function runListAdapters(parsed) {
    const adapters = listAdapters().map((adapter) => ({
        name: adapter.name,
        displayName: adapter.displayName,
        description: adapter.description,
        filePatterns: adapter.filePatterns,
    }));
    if (parsed.flags.json) {
        process.stdout.write(`${JSON.stringify({ adapters }, null, 2)}\n`);
        return;
    }
    const lines = ["Available adapters:"];
    for (const adapter of adapters) {
        lines.push(`- ${adapter.name} (${adapter.displayName})`);
        lines.push(`    ${adapter.description}`);
        lines.push(`    patterns: ${adapter.filePatterns.join(", ")}`);
    }
    process.stdout.write(`${lines.join("\n")}\n`);
}
function parseArgs(argv) {
    const flags = {};
    const positionals = [];
    let command;
    for (let i = 0; i < argv.length; i += 1) {
        const token = argv[i];
        if (!token)
            continue;
        if (token === "--") {
            positionals.push(...argv.slice(i + 1));
            break;
        }
        if (token.startsWith("--")) {
            const body = token.slice(2);
            const eq = body.indexOf("=");
            if (eq !== -1) {
                flags[body.slice(0, eq)] = body.slice(eq + 1);
                continue;
            }
            const next = argv[i + 1];
            if (next && takesValue(body) && isFlagValue(body, next)) {
                flags[body] = next;
                i += 1;
                continue;
            }
            flags[body] = true;
            continue;
        }
        if (token === "-h") {
            flags.help = true;
            continue;
        }
        if (token === "-v") {
            flags.version = true;
            continue;
        }
        if (!command) {
            command = token;
            continue;
        }
        positionals.push(token);
    }
    return { command, positionals, flags };
}
function takesValue(flag) {
    return [
        "from",
        "to",
        "input",
        "output",
        "left",
        "right",
        "left-from",
        "right-from",
        "source",
        "target",
        "strategy",
        "stale-days",
        "format",
    ].includes(flag);
}
function isFlagValue(flag, next) {
    if (!next.startsWith("-"))
        return true;
    return flag === "stale-days" && /^-?\d+(\.\d+)?$/.test(next);
}
function stringFlag(parsed, name) {
    const value = parsed.flags[name];
    return typeof value === "string" ? value : undefined;
}
function parseStaleDays(parsed) {
    if (!("stale-days" in parsed.flags))
        return undefined;
    const value = parsed.flags["stale-days"];
    if (value === true || value === undefined || value === "") {
        throw new Error("--stale-days requires a non-negative integer value.");
    }
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        throw new Error("--stale-days must be a non-negative integer.");
    }
    return Number(value);
}
function readPackageVersion() {
    try {
        const pkgPath = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
        const parsed = JSON.parse(readFileSync(pkgPath, "utf8"));
        if (parsed.version)
            return parsed.version;
    }
    catch {
        // Fall through to the release version when package.json cannot be read.
    }
    return "0.4.0";
}
main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`membridge: ${message}\n`);
    process.exitCode = 1;
});
//# sourceMappingURL=cli.js.map