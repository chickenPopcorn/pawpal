import { test, expect } from "./fake-supabase";

test("Speed stays visible and keyboard users can expand practice details", async ({
  page,
  supabase,
}) => {
  await page.goto("/");
  const details = page.locator(".piano-details");
  await expect(page.getByText("Speed", { exact: true })).toBeVisible();
  await expect(details.getByText("Velocity", { exact: false })).toBeHidden();
  const summary = details.locator("summary");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(details.getByText(/Average timing error/)).toBeVisible();
  const tolerance = page.getByRole("combobox", { name: "Timing tolerance" });
  await tolerance.selectOption("0.12");
  await expect
    .poll(() => supabase.settingsUploads.at(-1)?.tolerance)
    .toBe(0.12);
  await summary.focus();
  await page.keyboard.press("Space");
  await expect(tolerance).toBeHidden();
});

test("phone keeps account actions together and wraps passage controls in pairs", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("h1").waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const mid = async (selector: string) =>
      page.locator(selector).evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
    expect(
      Math.abs((await mid(".account")) - (await mid(".device"))),
    ).toBeLessThan(3);
    for (const field of ["first", "last"]) {
      const pair = ".loop-bound:" + field + "-child";
      expect(
        Math.abs((await mid(pair + " input")) - (await mid(pair + " button"))),
      ).toBeLessThan(3);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 9 ·/ }).click();
  const notice = page
    .locator(".workbook-stamp-wrap")
    .getByText("Workbook stamps stay in this browser.");
  await expect(notice).toBeVisible();
  await page.keyboard.press("s");
  await page.keyboard.press("x");
  await expect(page.locator(".workbook-stamp-date")).toBeVisible();
  await expect(notice).toBeVisible();
});
