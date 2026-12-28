// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi } from "vitest";
import { Studio } from "../src/controller";
import type { Song } from "../src/song";

const session = vi.hoisted(() => ({
  studio: null as unknown as Studio,
  currentUser: "test",
  pendingSongs: 0,
  unavailableSongs: [],
  cloud: null,
}));
vi.mock("../src/session", () => session);
// Focus management does not require a graphics context or audio hardware.
vi.mock("../src/SheetTimeline", () => ({ SheetTimeline: () => null }));
vi.mock("../src/hands/scene", () => ({
  scene: () => ({ draw: vi.fn(), dispose: vi.fn() }),
}));
vi.mock("../src/render", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/render")>()),
  draw: vi.fn(),
}));
const { App } = await import("../src/App");

it("keeps keyboard focus in the studio when hand actions replace their own controls", async () => {
  const song: Song = {
    id: "bearpaws-summer-v1",
    title: "Hand study",
    library: { book: "movies" },
    ppq: 480,
    tempos: [],
    duration: 4,
    warnings: [],
    tracks: [{ id: 0, hand: "right", name: "Treble", count: 2 }],
    notes: [58, 84].map((pitch, i) => ({
      id: String(i),
      pitch,
      start: i * 0.2,
      end: i * 0.2 + 0.15,
      soundEnd: i * 0.2 + 0.15,
      velocity: 0.5,
      track: 0,
      channel: 0,
      finger: 3,
      fingerHand: "right",
    })),
  };
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const studio = (session.studio = new Studio([song]));
  vi.spyOn(studio, "init").mockImplementation(() => {});
  studio.mode("wait");
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () =>
      root.render(<App userId="test" email="" onSignOut={vi.fn()} />),
    );
    const watch = el.querySelector<HTMLButtonElement>(".watch-hands")!;
    watch.focus();
    await act(async () => watch.click());
    expect(document.activeElement).toBe(el.querySelector(".combined-toggle"));
    const moves = el.querySelector<HTMLSelectElement>(".move-actions select")!;
    moves.value = "0";
    await act(async () => {
      moves.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const back = el.querySelector<HTMLButtonElement>(
      '[aria-label="Fast move review"] button',
    )!;
    back.focus();
    await act(async () => back.click());
    expect(document.activeElement).toBe(moves);
    expect(studio.moveReview).toBeNull();
    expect(studio.playing).toBe(false);
  } finally {
    await act(async () => root.unmount());
    el.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
