import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

const script = fileURLToPath(
  new URL("../scripts/coverage-badge.mjs", import.meta.url),
);
let cwd;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "pawpal-badge-"));
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

function generate(pct) {
  writeFileSync(
    join(cwd, "summary.json"),
    JSON.stringify({ total: { lines: { pct } } }),
  );
  execFileSync(process.execPath, [script, "summary.json"], {
    cwd,
    stdio: "pipe",
  });
}

it.each([
  [87.43, "87.4%", "green"],
  [100, "100.0%", "brightgreen"],
  [0, "0.0%", "red"],
])("publishes matching SVG and JSON for %s percent", (pct, message, color) => {
  generate(pct);
  const read = (ext) =>
    readFileSync(join(cwd, "dist/badges/coverage." + ext), "utf8");
  expect(JSON.parse(read("json"))).toEqual({
    schemaVersion: 1,
    label: "coverage",
    message,
    color,
  });
  const svg = read("svg");
  expect(svg).toContain(`aria-label="coverage: ${message}"`);
  expect(svg).toContain(`>${message}</text>`);
  expect(svg).not.toMatch(/href=|<script/);
});

it("rejects missing coverage instead of publishing an invalid badge", () => {
  expect(() => generate(undefined)).toThrow(/total.lines.pct/);
});
