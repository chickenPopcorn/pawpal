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
      await expect(page.locator("[data-testid=waterfall]")).toBeVisible();
      await page.locator("[aria-controls=library-movies]").click();
      await page.locator("#library-movies .song").click();
      await page.getByRole("button", { name: "Listen" }).click();
      const pad = page.locator(".combined-piano [data-position]");
      await expect(pad).toHaveAttribute("data-renderer", "webgl");
      await expect(page.locator(".combined-toggle")).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await page.locator(".combined-toggle").click();
      await expect(page.locator(".combined-toggle")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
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
      await expect(page.locator("[data-testid=waterfall]")).toBeVisible();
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
      await page
        .locator(".combined-piano canvas[aria-hidden]")
        .dispatchEvent("webglcontextlost");
      await expect(pad).toHaveAttribute("data-renderer", "canvas");
      await page.getByRole("button", { name: "Retry 3D piano" }).press("Enter");
      await expect(toggle).toBeFocused();
      await expect(pad).toHaveAttribute("data-renderer", "webgl");
      for (const name of ["Wait for me", "Rhythm"]) {
        const mode = page.getByRole("button", { name, exact: true });
        await mode.click();
        await toggle.press("Enter");
        await expect(toggle).toBeFocused();
        await expect(mode).toHaveAttribute("aria-pressed", "true");
        await expect(pad).toHaveAttribute("data-renderer", "webgl");
      }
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

for (const fallback of [false, true]) {
  test(
    "Wait on a recital piece remains playable with " +
      (fallback ? "WebGL unavailable" : "optional 3D hands"),
    async ({ page }) => {
      if (fallback) await page.route("**/assets/scene-*.js", (r) => r.abort());
      await page.goto("/");
      const piano = page.getByTestId("waterfall");
      const toggle = page.getByRole("button", {
        name: "3D hands",
        exact: true,
      });
      const play = page.locator(".play");
      const mode = page.getByRole("button", {
        name: "Wait for me",
        exact: true,
      });
      await mode.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
      if (fallback) {
        await expect(
          page.getByRole("button", { name: "Retry 3D piano" }),
        ).toBeVisible();
        await expect(toggle).toBeDisabled();
        const retry = page.getByRole("button", { name: "Retry 3D piano" });
        await retry.press("Enter");
        await expect(retry).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(play).toHaveText("Play");
        await expect(page.locator(".fullscreen-toggle")).toHaveAttribute(
          "aria-expanded",
          "false",
        );
      } else {
        await expect(piano).toHaveAttribute("data-renderer", "webgl");
      }
      const surface = await piano.elementHandle();
      await play.click();
      await expect(play).toHaveText("Pause");
      const score = page.locator(".sheet-timeline-svg");
      await expect(score).toHaveAttribute("aria-valuenow", "0.75");
      if (!fallback) {
        const bounds = await piano.boundingBox();
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-pressed", "true");
        await expect(mode).toHaveAttribute("aria-pressed", "true");
        await expect(score).toHaveAttribute("aria-valuenow", "0.75");
        expect(await piano.boundingBox()).toEqual(bounds);
      }
      const box = (await piano.boundingBox())!;
      // G3 is the fifth white key. Try C3 first.
      await piano.click({ position: { x: 5, y: box.height * 0.72 } });
      await expect(page.locator(".hand-message")).toContainText(
        "You played C3. Try G3",
      );
      await piano.click({
        position: { x: (4.5 * box.width) / 22, y: box.height * 0.72 },
      });
      await expect
        .poll(async () => Number(await score.getAttribute("aria-valuenow")))
        .toBeGreaterThan(0.75);
      await expect(page.locator(".hand-message")).not.toContainText(
        "You played",
      );
      expect(await surface!.evaluate((el) => el.isConnected)).toBe(true);
      await expect(piano).toHaveAttribute(
        "data-renderer",
        fallback ? "canvas" : "webgl",
      );
    },
  );
}

test("missing fingering keeps the waterfall and explains why hands are unavailable", async ({
  page,
}) => {
  const item = LIBRARY[2];
  const notes = (
    (item.song as Record<string, unknown>).notes as Record<string, unknown>[]
  ).map((n) => ({
    ...n,
    finger: undefined,
    fingerHand: undefined,
  }));
  await page.route("**/library/" + item.entry.song, (r) =>
    r.request().method() === "GET"
      ? r.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: { ...item.song, notes },
        })
      : r.fallback(),
  );
  await page.goto("/");
  const btn = page.locator(".combined-toggle");
  await btn.click();
  await page.locator("[aria-controls=library-movies]").click();
  await page.locator("#library-movies .song").click();
  await expect(btn).toBeDisabled();
  await expect(page.locator(".hand-message")).toContainText("No fingering");
  await expect(page.getByTestId("waterfall")).toHaveAttribute(
    "data-renderer",
    "webgl",
  );
  await page.locator("[aria-controls=library-recital-3]").click();
  await page.locator("#library-recital-3 .song").click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
});
