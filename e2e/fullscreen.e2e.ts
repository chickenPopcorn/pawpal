import { test, expect } from "./fake-supabase";
test("a short fullscreen stage keeps the entire keyboard reachable", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      value: undefined,
    }),
  );
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await page.locator(".fullscreen-toggle").click();
  await expect(page.locator(".fullscreen-toggle")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  for (const [width, height] of [
    [844, 390],
    [667, 375],
    [568, 320],
    [1024, 600],
  ]) {
    await page.setViewportSize({ width, height });
    const piano = page.locator("[data-testid=waterfall]");
    await piano.scrollIntoViewIfNeeded();
    const rect = await piano.boundingBox();
    expect(rect!.height).toBeGreaterThan(132);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(height + 1);
  }
  await page.keyboard.press("Escape");
  await expect(page.locator(".fullscreen-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

for (const activation of ["Enter", "Space"]) {
  test(
    "fullscreen keeps Pause and Exit visible and lets Exit respond to " +
      activation,
    async ({ page }) => {
      await page.addInitScript(() =>
        Object.defineProperty(Element.prototype, "requestFullscreen", {
          value: undefined,
        }),
      );
      await page.goto("/");
      const exit = page.locator(".fullscreen-toggle");
      await exit.click();
      await expect(page.locator(".play")).toContainText("Pause");
      for (const [width, height] of [
        [390, 844],
        [568, 320],
        [320, 568],
      ]) {
        await page.setViewportSize({ width, height });
        await page
          .getByTestId("waterfall")
          .evaluate((e) => e.scrollIntoView({ block: "end" }));
        const strip = page.locator(".toolbar-strip");
        for (const end of [false, true]) {
          await strip.evaluate(
            (element, toEnd) =>
              (element.scrollLeft = toEnd ? element.scrollWidth : 0),
            end,
          );
          for (const button of [exit, page.locator(".play")])
            await expect(button).toBeInViewport({ ratio: 1 });
        }
      }
      await exit.focus();
      await page.keyboard.press(activation);
      await expect(exit).toHaveAttribute("aria-expanded", "false");
    },
  );
}

test("Waterfall and sheet music use the same fullscreen session, speed and position", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      value: undefined,
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  const enter = page.locator(".fullscreen-toggle"),
    play = page.locator(".play");
  const sheet = page.getByRole("radio", { name: "Sheet music" });
  const waterfall = page.getByRole("radio", { name: "Waterfall" });
  const bar = page.getByRole("slider", { name: "Playback position" });
  const score = page.locator(".sheet-timeline-svg");
  await page.getByLabel("Playback speed", { exact: true }).selectOption("65");
  await enter.click();
  await expect(play).toHaveText("Pause", { timeout: 15000 });
  await expect(waterfall).toBeChecked();
  await expect(score).toHaveCount(0);
  await expect(page.locator("[data-testid=waterfall]")).toBeVisible();
  await expect
    .poll(async () => Number(await bar.inputValue()))
    .toBeGreaterThan(0.15);
  const before = Number(await bar.inputValue());
  await sheet.click();
  await expect(score).toBeVisible();
  await expect(play).toHaveText("Pause");
  await expect
    .poll(async () => Number(await bar.inputValue()))
    .toBeGreaterThan(before);
  await expect(page.locator(".roll")).toHaveCount(0);
  await play.click();
  await expect(play).toHaveText("Play");
  const time = await bar.inputValue();
  await sheet.press("Shift+Tab");
  await expect(bar).toBeFocused();
  await bar.press("Tab");
  await expect(sheet).toBeFocused();
  await sheet.press("ArrowLeft");
  await expect(waterfall).toBeChecked();
  await expect(play).toHaveText("Play");
  await expect(bar).toHaveValue(time);
  await bar.press("ArrowRight");
  const changed = await bar.inputValue();
  expect(Number(changed)).toBeGreaterThan(Number(time));
  await sheet.click();
  await expect(score).toHaveAttribute("aria-valuenow", changed);
  await expect(page.getByLabel("Playback speed", { exact: true })).toHaveValue(
    "65",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-testid=waterfall]")).toBeVisible();
  await expect(score).toBeVisible();
  await expect(score).toHaveAttribute("aria-valuenow", changed);
  await expect(sheet).toHaveCount(0);
  await enter.click();
  await expect(sheet).toBeChecked();
  await expect(page.locator(".roll")).toHaveCount(0);
});

test("sheet practice keeps touch keys and wait feedback usable on short screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("/");
  await page.getByRole("button", { name: "Wait for me" }).click();
  await page.locator(".fullscreen-toggle").click();
  await expect(page.locator(".play")).toHaveText("Pause");
  await page.getByRole("radio", { name: "Sheet music" }).click();
  const keys = page.getByRole("img", { name: "Playable piano keyboard" });
  for (const el of [
    keys,
    page.locator(".sheet-timeline-svg"),
    page.locator(".focus-seek"),
    page.locator(".fullscreen-toggle"),
  ])
    await expect(el).toBeInViewport({ ratio: 1 });
  // Wait for the count-in to reach the first input gate.
  await expect(
    page.getByRole("slider", { name: "Playback position" }),
  ).toHaveValue("0.75");
  const live = page.locator(".keys-only [role=status]");
  await expect(live).toBeEmpty();
  const statusNode = await live.elementHandle();
  const rect = (await keys.boundingBox())!;
  await keys.click({ position: { x: 5, y: rect.height - 6 } });
  await expect(page.locator(".has-correction")).toContainText(
    "You played C3. Try G3",
  );
  expect(
    await statusNode!.evaluate(
      (node) => node.isConnected && node.textContent?.includes("Try G3"),
    ),
  ).toBe(true);
  await expect(keys).toBeInViewport({ ratio: 1 });
  await page.getByRole("radio", { name: "Waterfall" }).click();
  await expect(page.locator(".has-correction")).toContainText(
    "You played C3. Try G3",
  );
});

test("dragging the fullscreen slider holds the playhead at the loop end and resumes on release", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await page.locator(".fullscreen-toggle").click();
  const play = page.locator(".play");
  await expect(play).toHaveText("Pause", { timeout: 15000 });
  const view = page.getByRole("radio", { name: "Sheet music" });
  await view.click();
  await page.keyboard.press("Space");
  await expect(play).toHaveText("Play");
  await page.keyboard.press("Enter");
  await expect(play).toHaveText("Pause");
  const range = page.getByRole("slider", { name: "Playback position" });
  const box = (await range.boundingBox())!;
  const move = async (fraction: number) =>
    page.mouse.move(box.x + fraction * box.width, box.y + box.height / 2);
  await move(0.5);
  await page.mouse.down();
  await move(1);
  const end = Number(await range.getAttribute("max"));
  expect(Number(await range.inputValue())).toBeCloseTo(end, 2);
  await page.keyboard.press("Space");
  // Hold across multiple 20 ms transport ticks, long enough for a bad wrap.
  await page.waitForTimeout(180);
  expect(Number(await range.inputValue())).toBeCloseTo(end, 2);
  await move(0.35);
  const pos = Number(await range.inputValue());
  expect(pos).toBeLessThan(end * 0.5);
  await page.mouse.up();
  await expect
    .poll(async () => Number(await range.inputValue()))
    .toBeGreaterThan(pos + 0.08);
  await page.keyboard.press("Space");
  await expect(play).toHaveText("Play");
});

test("releasing at the end with looping off stays at the end", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  const loop = page.getByRole("button", { name: "Loop passage" });
  if ((await loop.getAttribute("aria-pressed")) === "true") await loop.click();
  await page.locator(".fullscreen-toggle").click();
  const play = page.locator(".play");
  await expect(play).toHaveText("Pause", { timeout: 15000 });
  const range = page.getByRole("slider", { name: "Playback position" });
  const box = (await range.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width, box.y + box.height / 2);
  await page.mouse.up();
  await expect(play).toHaveText("Play");
  await expect(range).toHaveValue((await range.getAttribute("max"))!);
});

test("the score keyboard grows with the available space and keeps its black-key boundary", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      value: undefined,
    }),
  );
  await page.setViewportSize({ width: 2566, height: 1152 });
  await page.goto("/");
  await page.getByRole("button", { name: "Wait for me" }).click();
  await page.locator(".fullscreen-toggle").click();
  await expect(page.locator(".play")).toHaveText("Pause");
  await page.getByRole("radio", { name: "Sheet music" }).click();
  const keys = page.getByRole("img", { name: "Playable piano keyboard" });
  const message = page.locator(".keys-only [role=status]");
  await expect(
    page.getByRole("slider", { name: "Playback position" }),
  ).toHaveValue("0.75");
  for (const [width, height, minHeight] of [
    [2566, 1152, 360],
    [1440, 900, 235],
    [568, 320, 52],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(keys).toBeInViewport({ ratio: 1 });
    const rect = (await keys.boundingBox())!;
    expect(rect.height).toBeGreaterThanOrEqual(minHeight);
    await expect
      .poll(() =>
        keys.evaluate(
          (el) => (el as HTMLCanvasElement).height / window.devicePixelRatio,
        ),
      )
      .toBeGreaterThanOrEqual(minHeight);
    // The same x is over C-sharp on the top two thirds and D below.
    const x = (1.12 * rect.width) / 22;
    await keys.click({ position: { x, y: rect.height * 0.6 } });
    await expect(message).toContainText("You played C♯3");
    const current = (await keys.boundingBox())!;
    await keys.click({ position: { x, y: current.height * 0.76 } });
    await expect(message).toContainText("You played D3");
    for (const el of [
      keys,
      page.locator(".sheet-timeline-svg"),
      page.locator(".focus-seek"),
      page.locator(".fullscreen-toggle"),
    ]) {
      await expect(el).toBeInViewport({ ratio: 1 });
    }
  }
});

test("fullscreen fits the practice controls on one line and keeps icons accessible", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      value: undefined,
    }),
  );
  await page.goto("/");
  await page.locator(".fullscreen-toggle").click();
  const toolbar = page.locator(".piano-expanded .practice-toolbar");
  const strip = toolbar.locator(".toolbar-strip");
  const play = toolbar.locator(".play");
  await expect(play).toHaveText("Pause");
  await play.click();
  await page.evaluate(() => document.fonts.ready);
  await expect(
    toolbar.getByRole("button", {
      name: /^(More|Less|Previous song|Next song)$/,
    }),
  ).toHaveCount(0);
  const mode = toolbar.getByRole("button", { name: "Rhythm" });
  const sheet = toolbar.getByRole("radio", { name: "Sheet music" });
  const exit = toolbar.getByRole("button", { name: "Exit full screen" });
  for (const width of [
    2560, 1720, 1620, 1440, 1400, 1366, 1280, 1220, 1110, 1024, 990, 940, 854,
    844, 768, 760, 390, 320,
  ]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 768 });
    const layout = await toolbar.evaluate((el) => {
      const strip = el.querySelector(".toolbar-strip")!;
      const mid = Array.from(el.querySelectorAll("button, select, label"))
        .filter((x) => x.getClientRects().length > 0)
        .map((x) => {
          const r = x.getBoundingClientRect();
          return r.y + r.height / 2;
        });
      return {
        rows: Math.max(...mid) - Math.min(...mid),
        scroll: strip.scrollWidth - strip.clientWidth,
        pageOverflow: el.scrollWidth - el.clientWidth,
      };
    });
    expect(layout.rows, "alignment at " + width).toBeLessThan(3);
    expect(
      layout.pageOverflow,
      "page overflow at " + width,
    ).toBeLessThanOrEqual(1);
    if (width >= 760)
      expect(layout.scroll, "toolbar overflow at " + width).toBeLessThanOrEqual(
        1,
      );
    await expect(mode).toBeVisible();
    await expect(sheet).toBeVisible();
    await expect(play).toBeInViewport({ ratio: 1 });
    await expect(exit).toBeInViewport({ ratio: 1 });
    if (width >= 1400)
      await expect(
        toolbar.locator(".focus-views label span").last(),
      ).toBeVisible();
    if (width >= 1220)
      await expect(toolbar.locator(".hand-label").first()).toBeVisible();
    if (width >= 1110)
      await expect(toolbar.locator(".mode-label").first()).toBeVisible();
    if (width <= 1024)
      await expect(toolbar.locator(".mode-icon").first()).toBeVisible();
  }
  await sheet.click();
  await expect(sheet).toBeChecked();
  await mode.click();
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  const theme = toolbar.getByRole("combobox", { name: "Appearance" });
  await theme.focus();
  await expect(theme).toBeInViewport({ ratio: 1 });
  expect(await strip.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
  await expect(play).toBeInViewport({ ratio: 1 });
  await exit.click();
  await expect(page.locator(".fullscreen-toggle")).toBeFocused();
});

test("keyboard entry and Escape keep focus on the corresponding playback control", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      value: undefined,
    }),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const selector of [".speed button:last-of-type", ".play"]) {
    await page.goto("/");
    // The second load first shows the page as it was left, inert until the app
    // renders over it (see index.html). Keys pressed on that copy do nothing.
    await expect(page.locator("#root > :not([inert]) .play")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator(".piano-expanded .play")).toHaveText("Pause");
    const control = page.locator(selector);
    for (
      let tab = 0;
      tab < 22 &&
      !(await control.evaluate((e) => document.activeElement === e));
      tab++
    )
      await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".fullscreen-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(control).toBeFocused();
    if (selector === ".play") {
      await page.keyboard.press("Enter");
      await expect(control).toHaveText("Play");
      await expect(page.locator(".fullscreen-toggle")).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    } else {
      const speed = page.getByRole("combobox", { name: "Playback speed" });
      const prior = Number(await speed.inputValue());
      await page.keyboard.press("Space");
      await expect(speed).toHaveValue(String(prior + 5));
      await expect(page.locator(".play")).toHaveText("Pause");
    }
  }
});

test("Space pauses after Escape removes a fullscreen-only control", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      value: undefined,
    }),
  );
  await page.goto("/");
  const toggle = page.locator(".fullscreen-toggle");
  const play = page.locator(".play");
  await expect(toggle).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(play).toHaveText("Pause");
  await page.getByRole("radio", { name: "Sheet music" }).click();
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Space");
  await expect(play).toHaveText("Play");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#piano-stage")).toBeFocused();
});
