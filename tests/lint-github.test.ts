import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  escapeGithubData,
  escapeGithubProperty,
  formatLintGithub,
  type LintResult,
} from "../src/lint.js";

describe("lint --format github", () => {
  it("escapes %, CR, and LF in workflow command data", () => {
    assert.equal(escapeGithubData("100%\r\nnext"), "100%25%0D%0Anext");
    assert.equal(escapeGithubProperty("a,b:c"), "a%2Cb%3Ac");
  });

  it("emits warning and notice commands and falls back without a file path", () => {
    const result: LintResult = {
      adapter: "markdown",
      adapters: ["markdown"],
      path: ".",
      files: ["MEMORY.md"],
      total: 2,
      findings: [
        {
          severity: "warn",
          code: "duplicate",
          message: "Exact duplicate entries (2): Always run tests.",
          ids: ["a", "b"],
          source: { adapter: "markdown", path: "MEMORY.md" },
        },
        {
          severity: "info",
          code: "undated",
          message: "Undated entry worth reviewing: Use named exports.",
          ids: ["c"],
        },
      ],
      counts: { warn: 1, info: 1 },
    };
    const output = formatLintGithub(result);
    assert.match(
      output,
      /^::warning file=MEMORY\.md,title=duplicate::Exact duplicate entries/m,
    );
    assert.match(
      output,
      /^::notice title=undated::Undated entry worth reviewing/m,
    );
  });
});
