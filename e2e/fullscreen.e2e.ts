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
    const piano = page.locator("canvas.piano");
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
        for (const open of [false, true]) {
          if (open) await page.locator(".more-practice").click();
          await page
            .locator("canvas.piano")
            .evaluate((e) => e.scrollIntoView({ block: "end" }));
          for (const button of [exit, page.locator(".play")])
            await expect(button).toBeInViewport({ ratio: 1 });
          if (open) await page.locator(".more-practice").click();
        }
      }
      await exit.focus();
      await page.keyboard.press(activation);
      await expect(exit).toHaveAttribute("aria-expanded", "false");
    },
  );
}
