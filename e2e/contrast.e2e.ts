import { test, expect } from "./fake-supabase";
import type { Locator } from "@playwright/test";

async function contrast(element: Locator, pseudo: string | null = null) {
  return element.evaluate((el, selector) => {
    const style = getComputedStyle(el, selector);
    const luminance = (rgb: string) => {
      const [r, g, b] = rgb.match(/[0-9.]+/g)!.map((n) => {
        const v = Number(n) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let parent: Element | null = el;
    while (
      parent &&
      getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)"
    )
      parent = parent.parentElement;
    const bg = luminance(getComputedStyle(parent!).backgroundColor),
      fg = luminance(style.color);
    return {
      ratio: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05),
      opacity: style.opacity,
    };
  }, pseudo);
}
for (const colorScheme of ["dark", "light"] as const)
  test(`calendar, search hint and off parts stay readable in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const search = page.getByRole("searchbox");
    await expect(search).toBeVisible();
    const hint = await contrast(search, "::placeholder");
    expect(hint.opacity).toBe("1");
    expect(hint.ratio).toBeGreaterThanOrEqual(4.5);
    await page.getByRole("button", { name: "Next month" }).click();
    // A February starting on Monday can have no adjacent days.
    if (!(await page.locator(".outside-month").count()))
      await page.getByRole("button", { name: "Next month" }).click();
    for (const sel of [
      ".practice-day.future:not(.outside-month)",
      ".practice-day.outside-month",
    ]) {
      const sample = await contrast(page.locator(sel).first());
      expect(sample.opacity).toBe("1");
      expect(sample.ratio).toBeGreaterThanOrEqual(4.5);
    }
    for (const part of ["Left", "Right", "Duet"]) {
      const button = page.locator(".hands").getByRole("button", { name: part });
      if (part !== "Duet") await button.click();
      await expect(button).toBeEnabled();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await page.mouse.move(0, 0);
      await expect(button).toHaveCSS("text-decoration-line", "none");
      const off = await contrast(button);
      expect(off.opacity).toBe("1");
      expect(off.ratio).toBeGreaterThanOrEqual(4.5);
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
    }
  });
