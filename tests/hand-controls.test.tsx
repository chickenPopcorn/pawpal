// @vitest-environment happy-dom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { it, afterEach, beforeEach, expect, vi } from "vitest";
import type { Song } from "../src/song";
const fake = vi.hoisted(() => ({
  playing: false,
  subscribe: vi.fn<(update: () => void) => () => void>(),
  notes: [] as Song["notes"],
  song: null as unknown as Song,
  settings: { names: false, mode: "listen" },
  practice: {
    groups: [] as { start: number; notes: Song["notes"] }[],
    hit: new Set(),
    missed: new Set(),
  },
  transport: { playing: false, speed: 1 },
  input: { down: new Set<number>(), sounding: new Set<number>() },
  position: 0,
  get livePosition() {
    return this.position;
  },
  virtual: vi.fn(),
}));
const view = vi.hoisted(() => ({
  draw: vi.fn(),
  dispose: vi.fn(),
  release: vi.fn(),
}));
vi.mock("../src/render", async (original) => ({
  ...(await original<typeof import("../src/render")>()),
  draw: (_canvas: unknown, opts: import("../src/render").PianoScene) =>
    opts.waterfall?.paintKeys?.({
      geometry: { keyHeight: 130, fall: 200, blackHeight: 80, apron: 40 },
      lights: new Map(),
    }),
}));
vi.mock("../src/session", () => ({ studio: fake }));
vi.mock("../src/hands/scene", () => ({ scene: () => view }));
const { HandControls } = await import("../src/hands/HandControls");
const { Combined, subscribeFrame } = await import("../src/hands/Combined");

const song: Song = {
  id: "exercise",
  title: "Exercise",
  ppq: 480,
  tempos: [{ tick: 0, microseconds: 500000 }],
  warnings: [],
  duration: 5,
  tracks: [
    { id: 0, name: "Bass", hand: "left", count: 2 },
    { id: 1, name: "Treble", hand: "right", count: 2 },
  ],
  notes: [48, 67, 65, 90].map((pitch, i) => ({
    id: "key" + i,
    pitch,
    start: i * 0.1,
    end: i * 0.1 + 0.07,
    soundEnd: i * 0.1 + 0.07,
    velocity: 0.6,
    channel: i % 2,
    track: i % 2,
    finger: 3,
    fingerHand: i % 2 ? "right" : "left",
  })),
};
let root: Root, box: HTMLDivElement;
let props: ComponentProps<typeof HandControls>;
async function render(change: Partial<typeof props> = {}) {
  props = { ...props, ...change };
  await act(async () => root.render(<HandControls {...props} />));
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
  props = {
    enabled: true,
    failed: false,
    onToggle: vi.fn(),
    seconds: 5,
    onRetry: vi.fn(),
  };
  fake.notes = song.notes;
  fake.song = song;
  fake.position = 0;
  fake.practice.groups = song.notes.map((n) => ({
    start: n.start,
    notes: [n],
  }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the 3D toggle without a separate move picker", async () => {
  await render();
  expect(box.querySelector("select")).toBeNull();
  expect(box.querySelectorAll("button")).toHaveLength(1);
  expect(box.querySelector("button")?.getAttribute("aria-pressed")).toBe(
    "true",
  );
});
it("offers the standard keyboard and a retry without leaving a stale picker", async () => {
  await render({ enabled: false });
  expect(box.querySelector("select")).toBeNull();
  expect(box.textContent).toContain("5 seconds");
  await render({ failed: true });
  expect(box.querySelector("[role=status]")?.textContent).toContain(
    "3D unavailable",
  );
  box.querySelector<HTMLButtonElement>(".retry-piano")!.click();
  expect(props.onRetry).toHaveBeenCalledOnce();
  expect(props.onToggle).not.toHaveBeenCalled();
});
it("coalesces transport ticks and cancels a queued frame on pause", () => {
  let update = () => {};
  const stop = vi.fn(),
    paint = vi.fn();
  fake.subscribe.mockImplementation((fn) => {
    update = fn;
    return stop;
  });
  const raf = vi.fn(() => 10),
    cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", raf);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const dispose = subscribeFrame(paint);
  fake.playing = true;
  update();
  update();
  expect(raf).toHaveBeenCalledOnce();
  fake.playing = false;
  update();
  expect(cancel).toHaveBeenCalledWith(10);
  expect(paint).toHaveBeenCalledOnce();
  dispose();
  expect(stop).toHaveBeenCalledOnce();
});
it("draws the current position and releases the renderer on fallback", async () => {
  const onToggle = vi.fn();
  const mount = async () => {
    await act(async () => {
      root.render(
        <Combined song={song} onToggle={onToggle} seconds={5} enabled={true} />,
      );
      await vi.dynamicImportSettled();
    });
  };
  await mount();
  await vi.waitFor(() => expect(view.draw).toHaveBeenCalled());
  const canvas = box.querySelector<HTMLCanvasElement>(
    "[data-testid=waterfall]",
  )!;
  expect(view.draw.mock.lastCall?.[6]).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  fake.position = 1.25;
  fake.notes = [song.notes[1]];
  await mount();
  expect(canvas.dataset.position).toBe("1.25");
  expect(view.draw).toHaveBeenLastCalledWith(
    song,
    expect.anything(),
    1.25,
    expect.objectContaining({
      notes: [expect.objectContaining({ note: song.notes[1] })],
    }),
    true,
    fake.input.down,
    undefined,
  );
  const before = view.draw.mock.calls.length;
  await mount();
  expect(view.draw.mock.calls).toHaveLength(before);
  // MIDI reset and window blur clear these same Set objects in place.
  fake.input.down.add(60);
  fake.input.sounding.add(60);
  await mount();
  fake.input.down.clear();
  await mount();
  fake.input.sounding.clear();
  await mount();
  expect(view.draw.mock.calls).toHaveLength(before + 3);
  await act(async () => {
    box.querySelector("canvas")!.dispatchEvent(new Event("webglcontextlost"));
  });
  expect(canvas.dataset.renderer).toBe("canvas");
  expect(box.textContent).toContain("Retry 3D piano");
  await act(async () => root.render(null));
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(view.release).toHaveBeenCalledOnce();
});
