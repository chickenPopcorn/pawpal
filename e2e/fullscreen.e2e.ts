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
