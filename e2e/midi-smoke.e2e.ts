import { expect, test } from "./fake-supabase";
test("Hold It accepts a fresh attempt after simulated MIDI disconnect and reconnect", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const input = {
      id: "test-piano",
      name: "Test piano",
      state: "connected",
      open: async () => {},
      close: async () => {},
      onmidimessage: null as
        null | ((e: { data: number[]; timeStamp: number }) => void),
    };
    const access = {
      inputs: new Map([[input.id, input]]),
      outputs: new Map(),
      onstatechange: null as null | (() => void),
    };
    Object.defineProperty(navigator, "requestMIDIAccess", {
      value: async () => access,
    });
    window.addEventListener("simulated-port", () => {
      const now = performance.now();
      input.onmidimessage!({ data: [144, 60, 85], timeStamp: now - 1000 });
      input.state = "disconnected";
      access.onstatechange!();
    });
    window.addEventListener("reconnect-port", () => {
      input.state = "connected";
      access.onstatechange!();
      const now = performance.now();
      input.onmidimessage!({ data: [144, 60, 85], timeStamp: now - 1000 });
      input.onmidimessage!({ data: [128, 60, 0], timeStamp: now });
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Connect your piano/ }).click();
  await expect(
    page.getByText("Piano connected", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Music Workbook 3/ }).click();
  await page.getByRole("button", { name: /^Page 6 ·/ }).click();
  await expect(page.locator(".workbook-beat")).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("simulated-port")));
  await expect(page.locator(".workbook-hint")).toContainText(
    "Key connection lost",
  );
  await expect(page.locator(".workbook-beat")).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("reconnect-port")));
  await expect(page.locator(".workbook-beat")).toHaveCount(2);
});
