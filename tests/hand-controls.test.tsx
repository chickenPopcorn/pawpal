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
  settings: { names: false },
  input: { down: new Set<number>() },
  position: 0,
  virtual: vi.fn(),
}));
const view = vi.hoisted(() => ({
  draw: vi.fn(),
  dispose: vi.fn(),
  keyAt: vi.fn(),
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
  props = { enabled: true, failed: false, onToggle: vi.fn() };
  fake.notes = song.notes;
  fake.song = song;
  fake.position = 0;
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
    "Standard keyboard",
  );
  box.querySelector("button")!.click();
  expect(props.onToggle).toHaveBeenCalledOnce();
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
  const onFailure = vi.fn();
  const mount = async () => {
    await act(async () => {
      root.render(<Combined song={song} onFailure={onFailure} />);
      await vi.dynamicImportSettled();
    });
  };
  await mount();
  await vi.waitFor(() => expect(view.draw).toHaveBeenCalled());
  const canvas = box.querySelector("canvas")!;
  fake.position = 1.25;
  fake.notes = [song.notes[1]];
  await mount();
  expect(canvas.dataset.position).toBe("1.25");
  expect(view.draw).toHaveBeenLastCalledWith(
    1.25,
    new Set(["key1"]),
    fake.input.down,
    false,
  );
  canvas.dispatchEvent(new Event("webglcontextlost"));
  expect(onFailure).toHaveBeenCalledOnce();
  await act(async () => root.render(null));
  expect(view.dispose).toHaveBeenCalledOnce();
});
