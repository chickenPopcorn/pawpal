import { expect, test, LIBRARY } from "./fake-supabase";

// Synthetic two-hand input only. The app loads actual arrangements privately.
for (const id of ["bearpaws-river-flows-in-you-v1", "bearpaws-summer-v1"]) {
  test(
    "Combined hands share the score clock and fall back for " + id,
    async ({ page }) => {
      const headers = { "access-control-allow-origin": "*" };
      const entry = {
        id,
        collection: "movies",
        title: "Hand exercise",
        song: "songs/" + id + ".json",
      };
      await page.route("**/library/index.json", (route) =>
        route.request().method() === "GET"
          ? route.fulfill({
              headers,
              json: { version: 1, songs: [LIBRARY[0].entry, entry] },
            })
          : route.fallback(),
      );
      await page.route("**/library/" + entry.song, (route) =>
        route.request().method() === "GET"
          ? route.fulfill({
              headers,
              json: {
                id,
                title: entry.title,
                ppq: 480,
                tempos: [{ tick: 0, microseconds: 500000 }],
                warnings: [],
                duration: 4,
                tracks: ["left", "right"].map((hand, i) => ({
                  id: i,
                  hand,
                  name: hand,
                  count: 2,
                })),
                notes: [48, 70, 49, 72].map((pitch, i) => ({
                  id: "key" + i,
                  pitch,
                  velocity: 0.6,
                  track: i % 2,
                  channel: i % 2,
                  start: i * 0.5,
                  end: i * 0.5 + 0.4,
                  soundEnd: i * 0.5 + 0.4,
                  finger: i < 2 ? 3 : 2,
                  fingerHand: i % 2 ? "right" : "left",
                })),
              },
            })
          : route.fallback(),
      );
      await page.goto("/");
      await expect(page.locator("canvas.piano")).toBeVisible();
      await page.locator("[aria-controls=library-movies]").click();
      await page.locator("#library-movies .song").click();
      await page.getByRole("button", { name: "Listen" }).click();
      const pad = page.locator(".combined-piano [data-position]");
      await expect(pad).toBeVisible();
      const score = page.locator(".sheet-timeline-svg");
      await score.press("ArrowRight");
      await expect
        .poll(async () => Number(await pad.getAttribute("data-position")))
        .toBeGreaterThan(0);
      const position = await score.getAttribute("aria-valuenow");
      await expect(pad).toHaveAttribute("data-position", position!);
      const toggle = page.getByRole("button", { name: "Combined hands" });
      await toggle.click();
      await expect(page.locator("canvas.piano")).toBeVisible();
      await toggle.click();
      await expect(pad).toHaveAttribute("data-position", position!);
      await page.locator(".play").click();
      await expect
        .poll(async () => Number(await pad.getAttribute("data-position")), {
          timeout: 15000,
        })
        .toBeGreaterThan(Number(position) + 0.1);
      await page.locator(".play").click();
      await expect(pad).toHaveAttribute(
        "data-position",
        (await score.getAttribute("aria-valuenow"))!,
      );
      await pad.dispatchEvent("webglcontextlost");
      await expect(page.locator("canvas.piano")).toBeVisible();
      await page.getByRole("button", { name: "Retry 3D hands" }).click();
      await expect(pad).toBeVisible();
      await page.getByRole("button", { name: "Wait for me" }).click();
      await expect(toggle).toHaveCount(0);
      await expect(page.locator("canvas.piano")).toBeVisible();
    },
  );
}
