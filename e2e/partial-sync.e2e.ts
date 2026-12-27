import { expect, test } from "./fake-supabase";
test("a partial cache owned by another learner is never adopted at studio startup", async ({
  page,
  supabase,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "cadence:adopting",
      JSON.stringify("previous-learner"),
    );
    localStorage.setItem(
      "cadence:settings",
      JSON.stringify({
        learnerName: "Previous learner",
        learnerNameChosen: true,
      }),
    );
    localStorage.setItem(
      "cadence:progress:previous",
      JSON.stringify({ best: 95 }),
    );
  });
  await page.goto("/");
  await expect(page.getByText("George’s practice")).toBeVisible();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("cadence:progress:previous"),
    ),
  ).toBeNull();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  expect(supabase.progress.has("previous")).toBe(false);
  expect(
    supabase.settingsUploads.some((s) => s.learnerName === "Previous learner"),
  ).toBe(false);
});
