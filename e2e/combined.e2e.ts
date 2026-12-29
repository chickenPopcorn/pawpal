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
      await expect(page.locator(".hand-controls select")).toHaveCount(0);
      const speed = page.getByRole("combobox", { name: "Playback speed" });
      await page.getByRole("button", { name: "Decrease speed by 5%" }).click();
      await expect(speed).toHaveValue("95");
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
      await expect(speed).toHaveValue("95");
      await page.getByRole("button", { name: "Show guide" }).click();
      await switchToWaterfall.click();
      await expect(pad).toHaveAttribute("data-position", point!);
      await switchToScore.click();
      await expect(
        page.getByRole("button", { name: "Show score" }),
      ).toBeVisible();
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

test("changing songs during a delayed scrub resume leaves the new song paused at the library", async ({
  page,
}) => {
  // A 3D-enabled id makes this a transition between two practice layouts.
  const id = "bearpaws-summer-v1";
  const entry = {
    collection: "movies",
    title: LIBRARY[2].entry.title,
    id,
    song: "songs/" + id + ".json",
  };
  const headers = { "access-control-allow-origin": "*" };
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
      ? route.fulfill({ headers, json: { ...LIBRARY[2].song, id } })
      : route.fallback(),
  );
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/audio/**", async (route) => {
    await pending;
    await route.continue().catch(() => {});
  });
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await page.locator("[aria-controls=library-movies]").click();
    await page.locator("#library-movies .song").click();
    await page.getByRole("button", { name: "Listen", exact: true }).click();
    await expect(page.locator(".engraved-ink")).toBeVisible();
    const play = page.locator(".play");
    await play.click();
    await expect(play).toHaveText("Loading…");
    const score = page.locator(".sheet-timeline-svg");
    await score.scrollIntoViewIfNeeded();
    const rect = (await score.boundingBox())!;
    await page.mouse.move(rect.x + rect.width * 0.32, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      rect.x + rect.width * 0.62,
      rect.y + rect.height / 2,
      { steps: 3 },
    );
    await page.mouse.up();
    await expect(play).toHaveText("Loading…");
    const book = page.locator("[aria-controls=library-recital-3]");
    if ((await book.getAttribute("aria-expanded")) !== "true")
      await book.click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator("#library-recital-3 .song").click();
    release();
    await expect(play).toHaveText("Play");
    await expect(page.locator("#library-recital-3 .song")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  } finally {
    release();
  }
});
