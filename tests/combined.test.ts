import { describe, expect, it } from "vitest";
import {
  assignments,
  instrument,
  hasCombined,
  prepare,
  pairedPose,
  demonstration,
  keyDepth,
} from "../src/hands/plan";
import type { Note, Song, Finger } from "../src/song";

function event(
  pitch: number,
  t: number,
  f: Finger,
  side: "left" | "right" = "right",
  duration = 0.24,
): Note {
  const track = side === "left" ? 1 : 2;
  return {
    id: [t, pitch, track].join("/"),
    pitch,
    start: t,
    end: t + duration,
    soundEnd: t + duration,
    track,
    channel: track,
    velocity: 0.6,
    finger: f,
    fingerHand: side,
  };
}
function batch(notes: Note[]): Song {
  return {
    id: "practice",
    ppq: 480,
    tempos: [{ tick: 0, microseconds: 500000 }],
    duration: 6,
    title: "Hand test",
    warnings: [],
    notes,
    library: { book: "movies" },
    tracks: [
      { id: 1, name: "Left", hand: "left", count: 0 },
      { id: 2, name: "Right", hand: "right", count: 0 },
    ],
  };
}
describe("Combined motion", () => {
  it("keeps compact movie layout separate from hand availability", () => {
    const s = batch([]);
    expect(hasCombined(s)).toBe(false);
    for (const id of ["bearpaws-river-flows-in-you-v1", "bearpaws-summer-v1"]) {
      expect(hasCombined({ ...s, id })).toBe(true);
      expect(hasCombined({ ...s, id, library: { book: "classical" } })).toBe(
        false,
      );
    }
  });
  it("keeps right-only fingertips aligned to a full keyboard with a low bass track", () => {
    const right = event(60, 0, 1);
    const song = batch([event(36, 0, 5, "left"), right]);
    const keyboard = instrument(song);
    const expected = keyboard.keys.find((key) => key.pitch === 60)!;
    expect(expected.cx).toBe(14.5);
    for (const skip of [false, true]) {
      if (skip) song.tracks[0].hand = "off";
      const selected = assignments(song, [right]);
      expect(selected.keys).toEqual(keyboard.keys);
      const plan = prepare(song, selected);
      const [left, hand] = demonstration(plan, 0, true, new Set());
      expect(left).toBeUndefined();
      expect(hand!.fingers[0].tip[0]).toBeCloseTo(expected.cx);
    }
  });
  it("uses a common center for reachable notes and moves for a distant target", () => {
    const s = batch([
      event(60, 0, 1),
      event(63, 0.25, 3),
      event(67, 0.5, 5),
      event(84, 1, 5),
    ]);
    const { plans } = prepare(s);
    const [a, b, c, d] = plans[1].frames;
    expect([b.center, c.center]).toEqual([a.center, a.center]);
    expect(d.center).not.toBe(c.center);
    expect(plans[0].frames).toHaveLength(0);
    expect(pairedPose(plans, 0.6)[0]).toBeUndefined();
    expect(pairedPose(plans, 0.9)[1]!.x).toBeGreaterThan(c.center);
    expect(pairedPose(plans, 0.9)[1]!.x).toBeLessThan(d.center);
  });
  it("hits every assigned key, holds a shared finger and is deterministic after a seek", () => {
    const s = batch([
      event(48, 0.1, 5, "left"),
      event(60, 0.1, 1, "right", 0.9),
      event(64, 0.1, 3),
      event(66, 0.5, 4),
      event(85, 1.5, 5),
      event(60, 2, 1, "left"),
    ]);
    const copy = structuredClone(s);
    const { plans, notes } = prepare(s);
    const before = pairedPose(plans, 0.41);
    for (const n of notes) {
      const h = pairedPose(plans, n.t)[n.s]!;
      const pad = h.fingers[n.index];
      expect(pad.hit).toBe(1);
      expect(pad.tip[0]).toBeCloseTo(n.key.cx);
      expect(pad.tip[2] - pad.radius).toBeCloseTo(
        (n.key.black ? 0.39 : 0) - 0.115 * keyDepth(n, n.t),
      );
    }
    expect(before[1]!.fingers[0].hit).toBe(1);
    for (let t = 0; t < 3; t += 1 / 60) {
      for (const hand of pairedPose(plans, t)) {
        for (const pad of hand!.fingers)
          expect(pad.tip.every(Number.isFinite)).toBe(true);
      }
    }
    expect(pairedPose(plans, 0.41)).toEqual(before);
    expect(s).toEqual(copy);
  });
  it("isolates missing, conflicting and unreachable assignments by hand and onset", () => {
    for (const broken of [
      [{ ...event(60, 0, 3), finger: undefined }],
      [event(60, 0, 2), event(65, 0, 2)],
      [event(48, 0, 1), event(88, 0, 5)],
    ]) {
      const s = batch([...broken, event(48, 0, 5, "left"), event(64, 1, 3)]);
      const original = structuredClone(s);
      const plan = prepare(s);
      expect(plan.gaps).toHaveLength(1);
      const [left, right] = demonstration(plan, 0, true, new Set());
      expect(left).toBeDefined();
      expect(right).toBeUndefined();
      expect(demonstration(plan, 1, true, new Set())[1]).toBeDefined();
      expect(s).toEqual(original);
    }
  });
  it("uses one gate for offset chord members and hovers until a real press", () => {
    const plan = prepare(batch([event(60, 0, 1), event(64, 0.0005, 3)]));
    expect(plan.plans[1].frames).toHaveLength(1);
    const fingers = demonstration(plan, 0, false, new Set([60]))[1]!.fingers;
    expect(fingers[0].hit).toBe(1);
    expect(fingers[2].hit).toBe(0);
    expect(fingers[2].tip[2]).toBeGreaterThan(fingers[2].radius);
    expect(demonstration(plan, 0, true, new Set())[1]!.fingers[2].hit).toBe(1);
  });
});

describe("waterfall key states", () => {
  it("never lights a Wait target as pressed until input arrives", async () => {
    const { keyLights } = await import("../src/render");
    const targets = new Map([[60, event(60, 0, 1)]]);
    const hands = new Map([[2, "right"]]);
    const lights = keyLights(new Map(), targets, hands, new Set(), 0);
    expect(lights.size).toBe(0);
    const held = keyLights(new Map(), targets, hands, new Set([60, 61]), 0, 61);
    expect(held.get(60)?.pressed).toBe(true);
    expect(held.get(61)?.color).not.toBe(held.get(60)?.color);
    const pedal = keyLights(targets, undefined, hands, new Set(), 0.5);
    expect(pedal.get(60)?.pressed).toBe(false);
  });
  it("gives the space for the hands' palms to the falling notes while the hands are off", async () => {
    const { waterfallGeometry, pianoKeyAt } = await import("../src/render");
    const s = batch([event(48, 0, 5, "left")]);
    const [width, height] = [830, 410];
    const white = width / 22;
    const on = waterfallGeometry(height, white, true);
    const off = waterfallGeometry(height, white, false);
    expect(off.keyHeight).toBe(on.keyHeight);
    expect(off.apron).toBeLessThanOrEqual(10);
    expect(off.fall).toBeGreaterThan(on.fall);
    expect(off.fall + off.keyHeight + off.apron).toBeCloseTo(height);
    // A tap low on the keys lands only where they are drawn.
    const y = off.fall + off.keyHeight - 1;
    expect(pianoKeyAt(s, 0.001, y, height, width, false)).toBe(48);
    expect(pianoKeyAt(s, 0.001, y, height, width, true)).toBeUndefined();
  });
  it("shares touch boundaries for black and white keys on tall and short screens", async () => {
    const { waterfallGeometry, pianoKeyAt, keyLayout, range } =
      await import("../src/render");
    const s = batch([event(48, 0, 5, "left"), event(96, 1, 2)]);
    const keys = keyLayout(...range(s));
    for (const [width, height] of [
      [300, 620],
      [556, 164],
      [830, 255],
      [1390, 694],
    ]) {
      const layout = waterfallGeometry(height, width * keys[0].width);
      expect(layout.keyHeight).toBeGreaterThanOrEqual(
        height >= 300 && width > 700 ? 132 : 96,
      );
      for (const k of keys) {
        const x = k.x + k.width / 2;
        expect(
          pianoKeyAt(
            s,
            x,
            layout.fall + layout.keyHeight * (k.black ? 0.35 : 0.84),
            height,
            width,
          ),
        ).toEqual(k.pitch);
        expect(
          pianoKeyAt(s, x, layout.fall - 1, height, width),
        ).toBeUndefined();
        expect(pianoKeyAt(s, x, height - 1, height, width)).toBeUndefined();
      }
    }
  });
});
