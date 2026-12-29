import { expect, test } from "./fake-supabase";

test("System tracks the OS, an override survives reload, and notation stays on paper", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const appearance = page.getByRole("combobox", { name: "Appearance" });
  const root = page.locator("html");
  await expect(appearance).toHaveValue("system");
  await expect(root).toHaveCSS("color-scheme", "dark");
  await expect(page.locator(".sheet-timeline")).toHaveCSS(
    "color-scheme",
    "light",
  );
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveCSS("color-scheme", "light");
  await appearance.selectOption("dark");
  await page.reload();
  await expect(appearance).toHaveValue("dark");
  await expect(root).toHaveCSS("color-scheme", "dark");
  await expect(page.locator(".top")).toHaveCSS(
    "background-color",
    "rgb(9, 12, 22)",
  );
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 9 ·/ }).click();
  await expect(page.locator(".workbook-roll")).toHaveCSS(
    "color-scheme",
    "dark",
  );
  await appearance.selectOption("light");
  await expect(page.locator(".workbook-roll")).toHaveCSS(
    "color-scheme",
    "light",
  );
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.locator(".signin-google")).toBeVisible();
  await expect(appearance).toHaveValue("light");
  await appearance.selectOption("dark");
  await expect(page.locator(".signin-card")).toHaveCSS("color-scheme", "dark");
});

test("speed steps, direct choices and appearance work during full screen practice", async ({
  page,
  supabase,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  const slower = page.getByRole("button", { name: "Decrease speed by 5%" });
  const faster = page.getByRole("button", { name: "Increase speed by 5%" });
  const speed = page.getByRole("combobox", { name: "Playback speed" });
  await speed.selectOption("20");
  await expect(slower).toBeDisabled();
  await speed.selectOption("140");
  await expect(faster).toBeDisabled();
  await slower.click();
  await expect(speed).toHaveValue("135");
  await speed.selectOption("80");
  await page.locator(".fullscreen-toggle").click();
  await expect(page.locator(".play")).toContainText("Pause");
  await faster.focus();
  await faster.press("Space");
  await expect(speed).toHaveValue("85");
  await page.getByRole("combobox", { name: "Appearance" }).selectOption("dark");
  await expect(page.locator(".piano-expanded")).toHaveCSS(
    "color-scheme",
    "dark",
  );
  await expect(page.locator(".play")).toContainText("Pause");
  await expect(speed).toHaveValue("85");
  await expect.poll(() => supabase.settingsUploads.at(-1)?.speed).toBe(0.85);
  await page.locator(".fullscreen-toggle").click();
  await expect(page.locator(".top select[aria-label=Appearance]")).toHaveValue(
    "dark",
  );
});

test("repeated keyboard presses stop at the speed limits without triggering playback", async ({
  page,
}) => {
  await page.goto("/");
  const speed = page.getByRole("combobox", { name: "Playback speed" });
  for (const [start, direction, key, limit] of [
    ["25", "Decrease", "Space", "20"],
    ["135", "Increase", "Enter", "140"],
  ] as const) {
    await speed.selectOption(start);
    const button = page.getByRole("button", {
      name: direction + " speed by 5%",
    });
    await button.focus();
    await page.keyboard.press(key);
    await expect(button).toBeDisabled();
    await expect(button).toBeFocused();
    await page.keyboard.press(key);
    await expect(speed).toHaveValue(limit);
    await expect(page.locator(".fullscreen-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(page.locator(".play")).toContainText("Play");
  }
});

test("high contrast fullscreen shows a readable native appearance picker without the overlaid icon", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.locator(".fullscreen-toggle").click();
  const theme = page.getByRole("combobox", { name: "Appearance" });
  await expect(page.locator(".piano-expanded .appearance svg")).toBeHidden();
  await expect(theme).toBeInViewport({ ratio: 1 });
  expect((await theme.boundingBox())!.width).toBeGreaterThan(75);
  await theme.selectOption("dark");
  await expect(theme).toHaveValue("dark");
});
