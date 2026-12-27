import { defineConfig } from "vitest/config";
import { palette } from "./src/palette";

// Emit CSS variables before the first paint. Canvas uses the same values
// without a computed-style read during playback.
const variables = Object.entries(palette)
  .map(([key, color]) => `--${key}:${color}`)
  .join(";");
export default defineConfig({
  base: "./",
  plugins: [
    {
      name: "pawpal-palette",
      transformIndexHtml() {
        return [
          { tag: "style", children: `:root{${variables}}`, injectTo: "head" },
        ];
      },
    },
  ],
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text-summary", "json-summary", "html"],
      // A floor just under today's numbers, so coverage cannot quietly drop.
      thresholds: { statements: 85, branches: 80, functions: 80, lines: 85 },
    },
  },
});
