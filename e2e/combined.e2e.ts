import { expect, test, LIBRARY } from "./fake-supabase";

// Synthetic two-hand input only. The app loads actual arrangements privately.
for (const id of ["bearpaws-river-flows-in-you-v1", "bearpaws-summer-v1"]) {
  test(
    "Combined hands share the score clock and fall back for " + id,
    async ({ page }) => {
      const graphicsErrors: string[] = [];
      page.on("console", (m) => {
        if (
          /GL_INVALID|INVALID_VALUE|INVALID_OPERATION|texSubImage/i.test(
            m.text(),
          )
        )
          graphicsErrors.push(m.text());
      });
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
                notes: [48, 60, 49, 84].map((pitch, i) => ({
                  id: "key" + i,
                  pitch,
                  velocity: 0.6,
                  track: i % 2,
                  channel: i % 2,
                  start: i * 0.25,
                  end: i * 0.25 + 0.4,
                  soundEnd: i * 0.25 + 0.4,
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
      for (const [width, height] of [
        [390, 844],
        [1280, 720],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(() =>
            pad.evaluate((c) =>
              Math.abs((c as HTMLCanvasElement).width - c.clientWidth),
            ),
          )
          .toBeLessThanOrEqual(1);
        await expect(pad).toBeInViewport({ ratio: 0.98 });
        await expect(page.locator(".play")).toBeInViewport();
      }
      expect(graphicsErrors).toEqual([]);
      const score = page.locator(".sheet-timeline-svg");
      await score.press("ArrowRight");
      await expect
        .poll(async () => Number(await pad.getAttribute("data-position")))
        .toBeGreaterThan(0);
      const position = await score.getAttribute("aria-valuenow");
      await expect(pad).toHaveAttribute("data-position", position!);
      const toggle = page.getByRole("button", {
        name: "3D hands",
        exact: true,
      });
      const picker = page.getByLabel("Review fast moves at 40% speed");
      const speed = page.getByRole("combobox", { name: "Playback speed" });
      await page.getByRole("button", { name: "Decrease speed by 5%" }).click();
      await expect(speed).toHaveValue("95");
      await picker.selectOption("0");
      await expect(speed).toHaveValue("40");
      await page.getByRole("button", { name: /Back to/ }).click();
      await expect(speed).toHaveValue("95");
      await expect(pad).toHaveAttribute("data-position", position!);
      await expect(picker).toBeFocused();
      await picker.selectOption("0");
      await page
        .getByRole("button", { name: "Return to song", exact: true })
        .press("Enter");
      await expect(picker).toBeFocused();
      await expect(speed).toHaveValue("95");
      await expect(pad).toHaveAttribute("data-position", position!);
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
      // A temporary slow loop can be studied in both views, then restored
      // from the score without remounting the practice session.
      const prior = await score.getAttribute("aria-valuenow");
      await picker.selectOption("0");
      const fullscreen = page.locator(".fullscreen-toggle");
      await fullscreen.click();
      await expect(page.locator(".play")).toHaveText("Pause");
      await page.locator(".play").click();
      const point = await pad.getAttribute("data-position");
      const switchToScore = page.getByRole("radio", { name: "Sheet music" });
      const switchToWaterfall = page.getByRole("radio", { name: "Waterfall" });
      await switchToScore.click();
      await expect(pad).toHaveCount(0);
      await expect(score).toHaveAttribute("aria-valuenow", point!);
      await expect(speed).toHaveValue("40");
      await page.getByRole("button", { name: "Show guide" }).click();
      await switchToWaterfall.click();
      await expect(pad).toHaveAttribute("data-position", point!);
      await switchToScore.click();
      await expect(
        page.getByRole("button", { name: "Show score" }),
      ).toBeVisible();
      await page.locator(".focus-review button").click();
      await expect(score).toHaveAttribute("aria-valuenow", prior!);
      await expect(speed).toHaveValue("95");
      await fullscreen.click();
      await expect(pad).toBeVisible();
      await pad.dispatchEvent("webglcontextlost");
      await expect(page.locator("canvas.piano")).toBeVisible();
      await page.getByRole("button", { name: "Retry 3D hands" }).click();
      await expect(pad).toBeVisible();
      await page.getByRole("button", { name: "Wait for me" }).click();
      await expect(toggle).toHaveCount(0);
      await expect(page.locator("canvas.piano")).toBeVisible();
      await page.getByRole("button", { name: "Watch 3D hands" }).press("Enter");
      await expect(toggle).toBeFocused();
      await expect(pad).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.getByRole("button", { name: "Listen" }),
      ).toHaveAttribute("aria-pressed", "true");
    },
  );
}
