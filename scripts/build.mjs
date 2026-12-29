#!/usr/bin/env node
/**
 * Compile src/ to dist/ when TypeScript is installed locally.
 *
 * GitHub installs run this from `prepare`. `npx github:...` usually has
 * devDependencies available, but `npm install -g github:...` on npm 10 does
 * not put `tsc` in the temporary clone. dist/ is committed so that global
 * install can still ship an executable CLI when the compiler is absent.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
const cli = join(root, "dist", "cli.js");

if (existsSync(tsc)) {
  const result = spawnSync(process.execPath, [tsc, "-p", join(root, "tsconfig.json")], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
} else if (!existsSync(cli)) {
  console.error(
    "memory-bridge: TypeScript is not installed and dist/cli.js is missing. Run npm install, then npm run build.",
  );
  process.exit(1);
}

if (!existsSync(cli)) {
  console.error("memory-bridge: build finished without producing dist/cli.js.");
  process.exit(1);
}

chmodSync(cli, 0o755);
