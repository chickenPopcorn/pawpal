import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// Pages hosts the README image directly. Keep the existing JSON endpoint
// available for older README links and other consumers.
const summaryPath = resolve(
  process.argv[2] ?? "coverage/coverage-summary.json",
);
const jsonPath = resolve(process.argv[3] ?? "dist/badges/coverage.json");
const svgPath = resolve(dirname(jsonPath), "coverage.svg");
const { total } = JSON.parse(await readFile(summaryPath, "utf8"));
const pct = total?.lines?.pct;
if (!Number.isFinite(pct) || pct < 0 || pct > 100)
  throw new Error("Expected total.lines.pct between 0 and 100");

const colors = [
  [90, "brightgreen", "#218739"],
  [80, "green", "#237a3b"],
  [70, "yellowgreen", "#587619"],
  [60, "yellow", "#926b00"],
  [50, "orange", "#b34900"],
  [0, "red", "#bb2525"],
];
const [, color, fill] = colors.find(([min]) => pct >= min);
const message = `${pct.toFixed(1)}%`;
const badge = { schemaVersion: 1, label: "coverage", message, color };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="116" height="20" role="img" aria-label="coverage: ${message}">
  <title>Line coverage: ${message}</title>
  <clipPath id="badge"><rect width="116" height="20" rx="3"/></clipPath>
  <g clip-path="url(#badge)">
    <rect width="66" height="20" fill="#484f58"/>
    <rect x="66" width="50" height="20" fill="${fill}"/>
  </g>
  <g fill="white" font-family="Verdana,Arial,sans-serif" font-size="11" text-anchor="middle">
    <text x="33" y="14">coverage</text>
    <text x="91" y="14">${message}</text>
  </g>
</svg>
`;
await mkdir(dirname(jsonPath), { recursive: true });
await writeFile(jsonPath, `${JSON.stringify(badge)}\n`);
await writeFile(svgPath, svg);
console.log(`Coverage badge: ${message} (${color}) at ${svgPath}`);
