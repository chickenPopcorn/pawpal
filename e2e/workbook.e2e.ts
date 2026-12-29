import { expect, test } from "./fake-supabase";

test("a workbook page paints on the piano and gets its stamp", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 9 · Bass Clef D/ }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Bass Clef D/,
  );
  await expect(page.locator(".workbook-heading .piece-book")).toHaveText(
    "Music Workbook 3 · Page 9",
  );
  const hint = page.getByRole("status").filter({ hasText: /./ }).last();
  await expect(page.locator(".workbook-prompt")).toHaveText(
    "Find TREBLE CLEF D",
  );

  // The computer keys stand in for the piano: S is D4, X is D3.
  await page.keyboard.press("x");
  await expect(page.locator(".workbook-hint")).toHaveText(
    "That is BASS CLEF D. Go higher.",
  );
  await page.keyboard.press("s");
  await expect(page.locator(".workbook-prompt")).toHaveText("Find BASS CLEF D");
  await page.keyboard.press("x");
  await expect(page.locator(".workbook-prompt")).toHaveText("Page 9 is done");
  await expect(hint).toBeVisible();
  await expect(page.locator(".workbook-stamp-date")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Page 9 · Bass Clef D/ }),
  ).toContainText("Done");

  // A song takes the page's place again.
  await page.getByRole("button", { name: /Music Recital Book 3/ }).click();
  await page.getByRole("button", { name: /^Dancing Raindrops/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Dancing Raindrops/,
  );
  await expect(page.locator(".workbook-prompt")).toHaveCount(0);
});

test("the computer keys play a page's notes even with Duet moving the song", async ({
  page,
}) => {
  await page.goto("/");
  // Dancing Raindrops' duet moves the student part up an octave.
  await page.getByRole("button", { name: "Duet" }).click();
  await expect(page.getByRole("button", { name: "Duet" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 9 · Bass Clef D/ }).click();
  await page.keyboard.press("s");
  await expect(page.locator(".workbook-prompt")).toHaveText("Find BASS CLEF D");
});

test("a computer key held as a page opens lets go of the note it played", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Duet" }).click();
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  // With Duet's octave up, Z plays middle C, page 7's first note.
  await page.keyboard.down("z");
  await page.getByRole("button", { name: /^Page 7 · Bass Clef C/ }).click();
  await page.keyboard.up("z");
  // A plays middle C on the page; it must be a fresh press.
  await page.keyboard.press("a");
  await expect(page.locator(".workbook-prompt")).toHaveText("Find BASS CLEF C");
});

test("a Find page can be finished from the computer keyboard, L being Skip", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 20 · 2nds/ }).click();
  const hint = page.locator(".workbook-hint");
  // E3 then D3: a 2nd. A melodic interval's notes come one after the other,
  // not within TOGETHER_MS (150 ms) of each other.
  const apart = () => page.waitForTimeout(250);
  await page.keyboard.press("c");
  await apart();
  await page.keyboard.press("x");
  await expect(hint).toHaveText("Yes! That is a 2nd: blue.");
  // C4 to E4 is a 3rd: L skips it.
  await page.keyboard.press("l");
  await expect(hint).toHaveText("Right: no 2nd there. Next card.");
  // D4 to E4, G4 to F4, C3 to D3, then skip G3 to E3.
  for (const [first, second] of [
    ["s", "d"],
    ["g", "f"],
    ["z", "x"],
  ]) {
    await page.keyboard.press(first);
    await expect(hint).toHaveText("Now the note on the right.");
    await apart();
    await page.keyboard.press(second);
    await expect(hint).toHaveText("Yes! That is a 2nd: blue.");
  }
  await page.keyboard.press("l");
  await expect(page.locator(".workbook-prompt")).toHaveText("Page 20 is done");
});

test("releasing Back with Shift held goes back one page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 9 · Bass Clef D/ }).click();
  await page.keyboard.down("Digit2");
  await page.keyboard.down("Shift");
  await page.keyboard.up("Digit2");
  await page.keyboard.up("Shift");
  await expect(page.locator(".workbook-heading .piece-book")).toHaveText(
    "Music Workbook 3 · Page 8",
    { timeout: 1500 },
  );
});

test.describe("touch workbook", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("the child can ask for help, play both notes and turn the page by touch", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Music Workbook 3/ }).tap();
    await page.getByRole("button", { name: /^Page 9 ·/ }).tap();
    const keys = page.locator(".workbook-keyboard");
    const tap = async (unit: number) => {
      await keys.evaluate((e) => e.scrollIntoView({ block: "center" }));
      const box = (await keys.boundingBox())!;
      await keys.tap({
        position: { x: (box.width * (unit + 0.5)) / 25, y: box.height - 20 },
      });
    };
    await tap(0);
    await expect(page.locator(".workbook-hint")).toContainText("Hint");
    await tap(13);
    await expect(page.locator(".workbook-prompt")).toHaveText(
      "Find BASS CLEF D",
    );
    await tap(6);
    await expect(page.locator(".workbook-prompt")).toHaveText("Page 9 is done");
    await tap(2);
    await expect(page.locator(".workbook-heading .piece-book")).toContainText(
      "Page 10",
    );
    await tap(1);
    await expect(page.locator(".workbook-heading .piece-book")).toContainText(
      "Page 9",
    );
  });
});

for (const [width, height] of [
  [1280, 720],
  [390, 844],
]) {
  test(
    "workbook selection and return keep the filtered list at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      const search = page.getByRole("searchbox");
      await search.fill("Bass Clef");
      const row = page.getByRole("button", { name: /^Page 9 ·/ });
      const prompt = page.locator(".workbook-prompt");
      await row.click();
      await expect(prompt).toBeFocused();
      await expect(prompt).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("s");
      await page.getByRole("button", { name: "Back to library" }).click();
      await expect(row).toBeFocused();
      await expect(row).toBeInViewport();
      await expect(search).toHaveValue("Bass Clef");
      await row.click();
      await expect(prompt).toBeFocused();
      await expect(prompt).toHaveText("Find BASS CLEF D");
    },
  );
}

test("find a workbook activity, continue to the next page, and return to the song", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("searchbox");
  await search.fill("unlisted activity");
  await expect(page.getByText("No matches", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await search.fill("Crayon Keys");
  await expect(page.locator(".library-results")).toContainText("8 results");
  await page.getByRole("button", { name: /^Page 9 ·/ }).click();
  await page.keyboard.press("s");
  await page.keyboard.press("x");
  await page.getByRole("button", { name: /Next page/ }).click();
  await expect(page.locator(".workbook-heading .piece-book")).toContainText(
    "Page 10",
  );
  await page.keyboard.press("2");
  await page.keyboard.press("s");
  await page.keyboard.press("x");
  await page.getByRole("button", { name: "Back to song" }).click();
  await expect(page.locator(".play")).toBeFocused();
  await expect(page.locator("h1")).toContainText("Dancing Raindrops");
});
