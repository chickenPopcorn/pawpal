import { expect, test } from "./fake-supabase";

test("a library that fails to load offers a retry", async ({
  page,
  supabase,
}) => {
  supabase.libraryDown = true;
  await page.goto("/");

  await expect(page.getByRole("alert")).toHaveText(
    "Your songs could not be loaded. Check your connection and try again.",
  );
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  supabase.libraryDown = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Dancing Raindrops/,
  );
});

test("only one tab runs the studio, and another can take it over", async ({
  context,
  page,
}) => {
  const studio = page.getByRole("heading", { level: 1 });
  const elsewhere =
    "Paw Pal is open in another tab. Practice there, or move it here.";
  await page.goto("/");
  await expect(studio).toHaveText(/Dancing Raindrops/);

  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByRole("alert")).toHaveText(elsewhere);

  await second.getByRole("button", { name: "Use here" }).click();
  await expect(second.getByRole("heading", { level: 1 })).toHaveText(
    /Dancing Raindrops/,
  );
  await expect(page.getByRole("alert")).toHaveText(elsewhere);
});

test("one unavailable song can be retried without closing the workbook", async ({
  page,
}) => {
  let failed = true;
  const seen: string[] = [];
  await page.route("**/songs/*.json", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const path = new URL(route.request().url()).pathname.split("/").pop()!;
    seen.push(path);
    if (failed && path === "e2e-film-theme-v1.json")
      return route.fulfill({
        status: 503,
        headers: { "access-control-allow-origin": "*" },
      });
    return route.fallback();
  });
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("Dancing Raindrops");
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 9 ·/ }).click();
  const retry = page.getByRole("button", { name: "Retry A Film Theme" });
  await expect(retry).toBeVisible();
  const count = seen.length;
  failed = false;
  await retry.click();
  await page.getByRole("button", { name: /Movie Themes/ }).click();
  await expect(
    page.getByRole("button", { name: /^A Film Theme/ }),
  ).toBeVisible();
  await expect(page.locator(".workbook-prompt")).toHaveText(
    "Find TREBLE CLEF D",
  );
  expect(seen.slice(count)).toEqual(["e2e-film-theme-v1.json"]);
});
