import type { Page } from "@playwright/test";
import { expect, test } from "./fake-supabase";

const songTitle = (page: Page) => page.getByRole("heading", { level: 1 });
const book = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(title) });
const song = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`^${title}`) });
const mode = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Practice mode" })
    .getByRole("button", { name });
const time = (page: Page) => page.locator(".time");

test("the studio shows George Bear’s Classes from the library", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByText("George Bear’s Classes 2")).toBeVisible();
  // The first song of the first book opens; the books start folded.
  await expect(songTitle(page)).toHaveText(/Dancing Raindrops/);
  await expect(book(page, "Music Lesson Book 3")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await book(page, "Music Recital Book 3").click();
  await expect(song(page, "Dancing Raindrops")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Movie Themes comes after the class books, outside their count; songs
  // from other collections stay out of the studio.
  await book(page, "Movie Themes").click();
  await expect(song(page, "A Film Theme")).toBeVisible();
  await expect(page.getByText("Ode to Joy")).toHaveCount(0);

  // Only a signed-in request reads the MIDI file, so the page fetches it and
  // saves it under the song's id.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download MIDI for Dancing Raindrops" })
      .click(),
  ]);
  expect(download.suggestedFilename()).toBe("cadence-dancing-raindrops-v1.mid");
  const saved = await download.createReadStream();
  const bytes: Buffer[] = [];
  for await (const chunk of saved) bytes.push(chunk as Buffer);
  expect(Buffer.concat(bytes).toString()).toBe("MThd");
  await expect(
    page.getByRole("region", { name: "Sheet music timeline" }),
  ).toBeVisible();
  await expect(time(page)).toHaveText("0:00 / 0:25");
});

test("the song header and playback controls stay together on phones and laptops", async ({
  page,
}) => {
  await page.goto("/");
  await book(page, "Movie Themes").click();
  await song(page, "A Film Theme").click();
  await expect(songTitle(page)).toHaveAccessibleName("A Film Theme");
  await expect(page.locator(".piece-book")).toHaveText("Movie Themes");
  await expect(
    page.locator(".hands").getByRole("button", { name: "Duet" }),
  ).toHaveCount(0);
  for (const width of [320, 390, 1280, 1632]) {
    await page.setViewportSize({ width, height: 844 });
    const speed = await page.locator(".speed").boundingBox();
    const full = await page.locator(".fullscreen-toggle").boundingBox();
    expect(
      Math.abs(speed!.y + speed!.height / 2 - (full!.y + full!.height / 2)),
    ).toBeLessThan(3);
    await expect(
      page.getByRole("button", { name: "Play", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

test("searching finds a song in another book", async ({ page }) => {
  await page.goto("/");
  await expect(book(page, "Music Lesson Book 3")).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  await page.getByRole("searchbox", { name: /Search songs/ }).fill("o'clock");
  await expect(book(page, "Music Lesson Book 3")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(song(page, "Dancing Raindrops")).toBeHidden();
  await expect(page.locator("#library-recital-3")).toHaveCount(0);
  await expect(page.locator(".library-results")).toContainText("1 result");

  await song(page, "Five O'Clock").click();
  await expect(songTitle(page)).toHaveText(/Five O'Clock/);
  await expect(
    page.getByText("Music Lesson Book 3", { exact: true }),
  ).toBeVisible();
});

test("the studio opens with the account's settings", async ({
  page,
  supabase,
}) => {
  supabase.settings = {
    mode: "rhythm",
    speed: 0.6,
    selected: "pawpal-five-oclock-v1",
    learnerName: "Georgie",
    learnerNameChosen: true,
  };
  await page.goto("/");

  await expect(songTitle(page)).toHaveText(/Five O'Clock/);
  await expect(mode(page, "Rhythm")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("combobox", { name: "Playback speed" }),
  ).toHaveValue("60");
  await expect(page.getByText("Georgie’s practice")).toBeVisible();
});

test("changed settings upload to the account", async ({ page, supabase }) => {
  await page.goto("/");
  await expect(mode(page, "Wait for me")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await mode(page, "Rhythm").click();
  await book(page, "Music Lesson Book 3").click();
  await song(page, "Five O'Clock").click();

  await expect
    .poll(() => supabase.settingsUploads.at(-1), { timeout: 10_000 })
    .toMatchObject({ mode: "rhythm", selected: "pawpal-five-oclock-v1" });
});

test("Listen plays the song and pauses", async ({ page }) => {
  await page.goto("/");
  await mode(page, "Listen").click();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(time(page)).not.toHaveText(/^0:00 \//, { timeout: 10_000 });

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  const paused = await time(page).textContent();
  await page.waitForTimeout(1500);
  await expect(time(page)).toHaveText(paused!);
});

test("the metronome counts in a bar before Rhythm plays", async ({
  page,
  supabase,
}) => {
  await page.goto("/");
  const metronome = page.getByRole("button", { name: "Metronome" });
  // Wait for me keeps no beat.
  await expect(metronome).toBeDisabled();
  await mode(page, "Rhythm").click();
  await metronome.click();
  await expect(metronome).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => supabase.settingsUploads.at(-1), { timeout: 10_000 })
    .toMatchObject({ click: true });

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  // At 80 BPM the count-in takes over two seconds, and the song waits.
  await page.waitForTimeout(1500);
  await expect(time(page)).toHaveText(/^0:00 \//);
  await expect(time(page)).not.toHaveText(/^0:00 \//, { timeout: 10_000 });
});

test("Wait for me waits for the right key", async ({ page, supabase }) => {
  await page.goto("/");
  const review = page.getByRole("region", { name: "Practice review" });
  const matched = review.locator(".stats > div", { hasText: "Matched" });
  await expect(mode(page, "Wait for me")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  // Dancing Raindrops starts on G3, the B key. A wrong key counts once the
  // count-in reaches that note, and never moves the song on.
  await expect(async () => {
    await page.keyboard.press("z");
    await expect(review).toContainText(/[1-9]\d* wrong presses/, {
      timeout: 250,
    });
  }).toPass({ timeout: 15_000 });
  await expect(matched).toContainText("0");

  await page.keyboard.press("b");
  await expect(matched).toContainText("1");
  await expect(review).toContainText("That’s it. Keep going.");

  // Practice saves the song's progress to the account.
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect
    .poll(() => supabase.progress.get("cadence-dancing-raindrops-v1"), {
      timeout: 10_000,
    })
    .toMatchObject({ attempts: 1 });
});

test("Play reveals the first left-hand target and Wait gives pitch guidance at laptop size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.locator(".play").click();
  await expect(page.locator(".play")).toContainText("Pause");
  for (const sel of [".play", ".sheet-timeline-svg", "[data-testid=waterfall]"])
    await expect(page.locator(sel)).toBeInViewport({ ratio: 1 });
  await expect(async () => {
    await page.keyboard.press("a");
    await expect(page.locator(".roll-caption")).toContainText(
      "You played C4. Try G3 with your left thumb.",
      { timeout: 250 },
    );
  }).toPass({ timeout: 10000 });
  await expect(page.locator(".feedback")).not.toContainText("timing window");
  await page.keyboard.press("b");
  await expect(page.locator(".roll-caption")).not.toContainText("You played");
});

test("a paused Rhythm miss starts its own replay loop", async ({ page }) => {
  await page.goto("/");
  await mode(page, "Rhythm").click();
  await page.getByRole("button", { name: "Loop passage" }).click();
  const play = page.locator(".play");
  await play.click();
  const replay = page.getByRole("button", { name: /^Replay G3 at/ }).first();
  await expect(replay).toBeVisible({ timeout: 10000 });
  await play.click();
  await expect(play).toContainText("Play");
  await replay.click();
  await expect(play).toContainText("Pause");
  await expect(
    page.getByRole("button", { name: "Loop passage" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(play).toBeInViewport();
});

test("phone startup puts the current piece and input help in reach", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const resume = page.getByRole("button", { name: "Resume practice" });
  await expect(resume).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".keyboard-help summary")).toBeInViewport();
  await expect(page.locator(".fullscreen-toggle")).toContainText(
    "Full screen & play",
  );
  await resume.click();
  await expect(page.locator(".play")).toContainText("Pause");
  await expect(page.locator(".play")).toBeInViewport();
});

test("single-hand practice sounds the other part while waiting only for the selected hand", async ({
  page,
}) => {
  // Observe actual Web Audio starts. The fixture opens with left-hand notes
  // and the right hand enters later. Duet stays off for the whole test.
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      document.dispatchEvent(new Event("sample-start"));
      start.apply(this, args);
    };
    document.addEventListener("sample-start", () => {
      document.documentElement.dataset.sampleStarted = "yes";
    });
  });
  await page.goto("/");
  const hands = page.getByRole("group", { name: "Practice hands" });
  const left = hands.getByRole("button", { name: "Left", exact: true });
  const play = page.locator(".play");
  const score = page.locator(".sheet-timeline-svg");
  await mode(page, "Wait for me").click();
  await play.click();
  await expect(score).toHaveAttribute("aria-valuenow", "0.75");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-sample-started",
    "yes",
  );
  await left.click();
  await expect(left).toHaveAttribute("aria-pressed", "false");
  await expect(left).toHaveAttribute(
    "aria-description",
    /Played automatically/,
  );
  await expect(hands.getByRole("button", { name: "Duet" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-sample-started",
    "yes",
    { timeout: 15000 },
  );
  await expect
    .poll(async () => Number(await score.getAttribute("aria-valuenow")))
    .toBeGreaterThan(1.5);
  await play.click();
  await left.click();
  await expect(left).not.toHaveAttribute(
    "aria-description",
    /Played automatically/,
  );
  await expect(play).toHaveText("Play");
});

test("the piano's recordings download once, then stay in the browser", async ({
  page,
}) => {
  // Routing turns off the browser's own cache, which forgets the recordings
  // each time the site is published.
  const downloads: string[] = [];
  let offline = false;
  await page.route("**/audio/**", (route) => {
    downloads.push(new URL(route.request().url()).pathname);
    return offline ? route.abort() : route.continue();
  });
  const listen = async () => {
    await page.goto("/");
    await expect(songTitle(page)).toHaveText(/Dancing Raindrops/);
    await mode(page, "Listen").click();
    await page.locator(".play").click();
    await expect(page.locator(".play")).toHaveText("Pause");
  };
  await listen();
  const first = downloads.length;
  expect(first).toBeGreaterThan(0);
  expect(new Set(downloads).size).toBe(first);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const [name] = await caches.keys();
        return (await (await caches.open(name)).keys()).length;
      }),
    )
    .toBe(first);

  offline = true;
  await listen();
  expect(downloads).toHaveLength(first);
});
