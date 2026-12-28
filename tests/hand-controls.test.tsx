// @vitest-environment happy-dom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { it, afterEach, beforeEach, expect, vi } from "vitest";
import type { Song } from "../src/song";
import { fastMoves } from "../src/hands/moves";
const fake = vi.hoisted(() => ({
  reviewMove: vi.fn(),
  endMoveReview: vi.fn(),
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
  props = {
    song,
    busy: false,
    enabled: true,
    playing: false,
    failed: false,
    onToggle: vi.fn(),
    review: null,
    left: true,
    right: true,
  };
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

it("limits slow loops to enabled hands and offers a way back", async () => {
  await render();
  expect(box.querySelectorAll("optgroup option")).toHaveLength(2);
  await render({ left: false });
  const pick = box.querySelector("select")!;
  expect(pick.textContent).toContain("Right");
  expect(pick.textContent).not.toContain("Left");
  pick.value = "0";
  pick.dispatchEvent(new Event("change", { bubbles: true }));
  expect(fake.reviewMove).toHaveBeenCalledWith(
    expect.objectContaining({ hand: "right" }),
  );
  await render({ review: { move: fastMoves(song)[1], position: 73 } });
  expect(pick.value).toBe("0");
  expect(box.textContent).toContain("Press Play");
  await render({ playing: true });
  expect(box.textContent).toContain("Repeating");
  const back = box.querySelector<HTMLButtonElement>(".end-move")!;
  expect(back.textContent).toContain("1:13");
  back.click();
  expect(fake.endMoveReview).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(pick);
  await render({ review: null, right: false });
  expect(box.querySelector("select")).toBeNull();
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
