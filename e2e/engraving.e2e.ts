import { expect, test } from "./fake-supabase";

for (const book of ["movies", "classical"])
  test(
    "engraving, seeking and guide for " + book,
    async ({ page, supabase }) => {
      // Reuse the fixture's own notes and vary just the book that publishes them.
      await page.route("**/library/index.json", async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const { LIBRARY } = await import("./fake-supabase");
        const songs = LIBRARY.map(({ entry }) =>
          entry.collection === "movies"
            ? { ...entry, collection: book }
            : entry,
        );
        return route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: { version: 1, songs },
        });
      });
      const chunks: string[] = [];
      page.on("request", (r) => {
        if (r.url().includes("/engrave-")) chunks.push(r.url());
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await expect(page.locator(".sheet-note-label").first()).toBeVisible();
      expect(chunks).toHaveLength(0);
      await page.locator('[aria-controls="library-' + book + '"]').click();
      await page.locator("#library-" + book + " .song").click();
      const sheet = page.getByRole("slider", {
        name: "Song position on sheet music",
      });
      const guide = page.getByRole("button", { name: "Show guide" });
      await expect(guide).toBeVisible();
      await expect(
        page.locator(".engraved-ink .vf-notehead").first(),
      ).toBeVisible();
      await expect(page.locator(".sheet-note-label")).toHaveCount(0);
      expect(chunks.length).toBeGreaterThan(0);
      await sheet.press("Home");
      await sheet.press("ArrowRight");
      const t = Number(await sheet.getAttribute("aria-valuenow"));
      expect(t).toBeGreaterThan(0);
      const next = sheet.locator("[data-note-id]").last();
      await next.click();
      expect(Number(await sheet.getAttribute("aria-valuenow"))).toBeGreaterThan(
        t,
      );
      const before = await sheet.getAttribute("aria-valuenow");
      await guide.click();
      await expect(page.locator(".sheet-note-label").first()).toBeVisible();
      expect(await sheet.getAttribute("aria-valuenow")).toBe(before);
      await page.getByRole("button", { name: "Show score" }).click();
      await expect(guide).toBeVisible();
      await sheet.press("Home");
      const box = (await sheet.boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, {
        steps: 5,
      });
      await page.mouse.up();
      expect(Number(await sheet.getAttribute("aria-valuenow"))).toBeGreaterThan(
        t,
      );
      await page.setViewportSize({ width: 390, height: 844 });
      // An enabled loop clamps seeks to just before its end.
      const loop = page.getByRole("button", { name: "Loop passage" });
      if ((await loop.getAttribute("aria-pressed")) === "true")
        await loop.click();
      await sheet.press("End");
      await expect(guide).toBeVisible();
      expect(await sheet.getAttribute("aria-valuenow")).toBe(
        await sheet.getAttribute("aria-valuemax"),
      );
      await page.locator('[aria-controls="library-recital-3"]').click();
      await page.locator("#library-recital-3 .song").click();
      await expect(guide).toHaveCount(0);
      await expect(page.locator(".sheet-note-label").first()).toBeVisible();
      expect(supabase.unexpected).toHaveLength(0);
    },
  );

test("a missing notation module leaves the practice guide playable", async ({
  page,
}) => {
  await page.route("**/assets/engrave-*.js", (route) => route.abort());
  await page.goto("/");
  await page.locator('[aria-controls="library-movies"]').click();
  await page.locator("#library-movies .song").click();
  await expect(page.getByRole("button", { name: "Guide only" })).toBeDisabled();
  await expect(page.locator(".sheet-note-label").first()).toBeVisible();
  await page.locator(".play").click();
  await expect(page.locator(".play")).toContainText("Pause");
});

test("Tall screens show one piano system through playback, seeking and Guide switches", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1680, height: 1050 });
  await page.goto("/");
  await page.locator('[aria-controls="library-movies"]').click();
  await page.locator("#library-movies .song").click();
  const rows = page.locator(".engraved-ink > svg");
  await expect(rows).toHaveCount(1);
  await page
    .getByRole("group", { name: "Practice mode" })
    .getByRole("button", { name: "Listen" })
    .click();
  const sheet = page.locator(".sheet-timeline-svg");
  const position = async () =>
    Number(await sheet.getAttribute("aria-valuenow"));
  const marker = sheet.locator(".sheet-playhead");
  const x = async () => (await marker.boundingBox())!.x;
  await sheet.press("Home");
  // The test arrangement opens with a one-beat count-in.
  await sheet.press("ArrowRight");
  const labels = rows.locator(".engraved-number");
  const firstLine = await labels.allTextContents();
  expect(firstLine.length).toBeGreaterThan(0);
  for (let i = 0; i < firstLine.length; i++)
    await sheet.press("Shift+ArrowRight");
  await expect(rows).toHaveCount(1);
  await expect(labels.first()).toHaveText(String(firstLine.length + 1));
  await sheet.press("ArrowLeft");
  await expect(labels).toHaveText(firstLine);
  await page.locator(".play").click();
  await expect(labels.first()).toHaveText(String(firstLine.length + 1), {
    timeout: 10000,
  });
  await expect(rows).toHaveCount(1);
  await page.locator(".play").click();
  await sheet.press("Home");
  const start = await x();
  await page.locator(".play").click();
  await expect.poll(x, { timeout: 10000 }).toBeGreaterThan(start + 5);
  const before = await position();
  await page.getByRole("button", { name: "Show guide" }).click();
  await expect(page.locator(".sheet-note-label").first()).toBeVisible();
  await expect.poll(position).toBeGreaterThan(before);
  const during = await position();
  await page.getByRole("button", { name: "Show score" }).click();
  await expect(rows).toHaveCount(1);
  await expect.poll(position).toBeGreaterThan(during);
  await expect(page.locator(".play")).toContainText("Pause");
  await page.locator(".play").click();
  await expect(page.locator(".play")).toContainText("Play");
});

test("the purple playhead follows a drag, turns rows in both directions and resumes only if playing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator('[aria-controls="library-movies"]').click();
  await page.locator("#library-movies .song").click();
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  const sheet = page.locator(".sheet-timeline-svg");
  const tip = sheet.locator(".sheet-playhead-tip");
  const line = sheet.locator(".sheet-playhead");
  const first = sheet.locator(".engraved-number").first();
  const position = async () =>
    Number(await sheet.getAttribute("aria-valuenow"));
  await expect(first).toBeVisible();
  await sheet.press("Home");
  const play = page.locator(".play");
  for (const running of [false, true]) {
    if (running) {
      await page.locator(".fullscreen-toggle").click();
      await expect(play).toHaveText("Pause");
      await page.getByRole("radio", { name: "Sheet music" }).click();
      await expect(first).toBeVisible();
    }
    await sheet.scrollIntoViewIfNeeded();
    const start = await first.textContent();
    const bounds = (await sheet.boundingBox())!;
    const handle = (await tip.boundingBox())!;
    const y = handle.y + handle.height / 2;
    await page.mouse.move(handle.x + handle.width / 2, y);
    await page.mouse.down();
    for (const fraction of [0.68, 0.4]) {
      const x = bounds.x + bounds.width * fraction;
      await page.mouse.move(x, y, { steps: 4 });
      const marker = (await line.boundingBox())!;
      expect(Math.abs(marker.x + marker.width / 2 - x)).toBeLessThan(2);
    }
    if (!running) {
      await page.mouse.move(bounds.x + bounds.width - 2, y);
      await expect(first).not.toHaveText(start!);
      await page.mouse.move(bounds.x + 2, y);
      await expect(first).toHaveText(start!);
      await page.mouse.move(bounds.x + bounds.width * 0.62, y);
    }
    const paused = await position();
    await page.mouse.up();
    if (running) {
      await expect.poll(position).toBeGreaterThan(paused + 0.05);
    } else {
      await expect(play).toHaveText("Play");
      expect(await position()).toBe(paused);
    }
  }
});

test("releasing the score during playback preserves the windowed practice layout and scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.locator('[aria-controls="library-movies"]').click();
  await page.locator("#library-movies .song").click();
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  const sheet = page.locator(".sheet-timeline-svg");
  await expect(sheet.locator(".engraved-ink")).toBeVisible();
  const play = page.locator(".play");
  await play.click();
  await expect(play).toHaveText("Pause");
  const stage = page.locator("#piano-stage");
  await expect(stage).toHaveClass(/is-practicing/);
  const y = await stage.evaluate((el) => {
    window.scrollBy(0, el.getBoundingClientRect().top + 75);
    return window.scrollY;
  });
  const box = (await sheet.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.38, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.6, {
    steps: 3,
  });
  const position = Number(await sheet.getAttribute("aria-valuenow"));
  await page.mouse.up();
  await expect
    .poll(async () => Number(await sheet.getAttribute("aria-valuenow")))
    .toBeGreaterThan(position + 0.06);
  expect(await page.evaluate(() => window.scrollY)).toBe(y);
});
