import { describe, expect, it } from "vitest";
import { hasCombined, prepare, pairedPose, keyDepth } from "../src/hands/plan";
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
  it("applies only to the two requested scores", () => {
    const s = batch([]);
    expect(hasCombined(s)).toBe(false);
    for (const id of ["bearpaws-river-flows-in-you-v1", "bearpaws-summer-v1"]) {
      expect(hasCombined({ ...s, id })).toBe(true);
      expect(hasCombined({ ...s, id, library: { book: "classical" } })).toBe(
        false,
      );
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
  it("rejects missing or conflicting assignments so the standard keyboard can take over", () => {
    expect(() =>
      prepare(batch([{ ...event(60, 0, 3), finger: undefined }])),
    ).toThrow("Missing finger");
    expect(() => prepare(batch([event(60, 0, 2), event(65, 0, 2)]))).toThrow(
      "Two attacks",
    );
    expect(() => prepare(batch([event(48, 0, 1), event(88, 0, 5)]))).toThrow(
      "Unplayable chord",
    );
  });
});

describe("fast move picker", () => {
  it("finds only wide, quick changes with the correct hand, bar and bounds", async () => {
    const { fastMoves } = await import("../src/hands/moves");
    const input = batch([
      event(60, 2, 1),
      event(84, 2.25, 4),
      event(55, 5.7, 2, "left"),
      event(36, 5.91, 5, "left"),
    ]);
    const before = structuredClone(input);
    const result = fastMoves(input);
    expect(result).toMatchObject([
      { hand: "right", bar: 2, time: 2.25 },
      { hand: "left", bar: 3, time: 5.91, end: 6 },
    ]);
    expect(input).toEqual(before);
    expect(fastMoves(batch([event(60, 0, 3), event(61, 0.1, 3)]))).toEqual([]);
    expect(
      fastMoves(batch([{ ...event(60, 0, 3), finger: undefined }])),
    ).toEqual([]);
  });
});
