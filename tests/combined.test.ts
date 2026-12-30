import { describe, expect, it } from "vitest";
import { Practice } from "../src/engine";
import { nextFingers } from "../src/hands/preview";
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
  it("moves the wrist and speeds up into the key, harder for louder notes", () => {
    const play = (velocity: number) => {
      const s = batch(
        ([1, 2, 3, 4, 5] as Finger[]).map((f, i) => ({
          ...event([60, 62, 64, 65, 67][i], 0.6 + i * 0.4, f),
          velocity,
        })),
      );
      const { plans } = prepare(s);
      const step = 0.004,
        height = (t: number) => pairedPose(plans, t)[1]!.fingers[2].tip[2],
        speeds = Array.from({ length: 50 }, (_, i) => {
          const t = 1.4 - 0.2 + i * step;
          return { t, down: (height(t) - height(t + step)) / step };
        });
      const peak = speeds.reduce((a, b) => (b.down > a.down ? b : a));
      const wrist = Array.from(
        { length: 60 },
        (_, i) => pairedPose(plans, 0.6 + i / 30)[1]!.wrist!.z,
      );
      return { peak, travel: Math.max(...wrist) - Math.min(...wrist) };
    };
    const soft = play(0.15),
      loud = play(1);
    // The fastest moment is the landing, not halfway down.
    expect(1.4 - soft.peak.t).toBeLessThan(0.03);
    expect(1.4 - loud.peak.t).toBeLessThan(0.03);
    expect(loud.peak.down).toBeGreaterThan(1.5 * soft.peak.down);
    expect(soft.travel).toBeGreaterThan(0.1);
    expect(loud.travel).toBeGreaterThan(soft.travel);
  });
  it("leads a jump with the wrist and never jumps between frames", () => {
    const jump = prepare(batch([event(48, 0.5, 1), event(72, 1.4, 1)])).plans;
    const mid = Array.from({ length: 90 }, (_, i) => 0.5 + i / 100).map(
      (t) => pairedPose(jump, t)[1]!.wrist!.x,
    );
    expect(Math.max(...mid)).toBeGreaterThan(0.2);

    const fingers: Finger[] = [1, 2, 3, 1, 2, 3, 4, 5];
    const scale = prepare(
      batch(
        [72, 74, 76, 77, 79, 81, 83, 84].map((pitch, i) =>
          event(pitch, 0.8 + i * 0.25, fingers[i], "right", 0.25),
        ),
      ),
    ).plans;
    const tips = (t: number) =>
      pairedPose(scale, t)[1]!.fingers.map((pad) => pad.tip);
    let largest = 0;
    for (let t = 0.3; t < 3; t += 1 / 120) {
      const a = tips(t),
        b = tips(t + 1 / 120);
      a.forEach((p, i) => {
        largest = Math.max(
          largest,
          Math.hypot(...p.map((x, k) => b[i][k] - x)),
        );
      });
    }
    // In key widths. A finger released over a passing thumb used to drop 0.4.
    expect(largest).toBeLessThan(0.38);
  });
  it("drifts through a fast arpeggio instead of racing between positions", () => {
    const pitches = [48, 52, 55, 60, 64, 67, 72, 76, 79, 84];
    const fingers: Finger[] = [1, 2, 3, 1, 2, 3, 1, 2, 3, 5];
    const down = (list: number[]) => [...list].reverse().slice(1);
    const order = [...pitches, ...down(pitches)],
      hand = [...fingers, ...(down(fingers) as Finger[])];
    for (const gap of [0.15, 0.25]) {
      const { plans, notes } = prepare(
        batch(
          order.map((pitch, i) =>
            event(pitch, 0.5 + i * gap, hand[i], "right", gap),
          ),
        ),
      );
      const tips = (t: number) =>
        pairedPose(plans, t)[1]!.fingers.map((pad) => pad.tip);
      let largest = 0;
      for (let t = 0.3; t < 0.5 + order.length * gap; t += 1 / 120) {
        const next = tips(t + 1 / 120);
        tips(t).forEach((p, i) => {
          largest = Math.max(
            largest,
            Math.hypot(...p.map((x, k) => next[i][k] - x)),
          );
        });
      }
      // In key widths. At 0.15 s a finger used to cover 0.9 in one frame.
      expect(largest).toBeLessThan(gap < 0.2 ? 0.55 : 0.45);
      for (const n of notes) {
        const pad = pairedPose(plans, n.t)[1]!.fingers[n.index];
        expect(pad.hit).toBe(1);
        expect(pad.tip[0]).toBeCloseTo(n.key.cx);
      }
    }
  });
  it("plans a very long song without freezing the page", () => {
    // Each key always takes the same finger, so nothing ends a search early.
    const order = [0, 1, 2, 3, 4, 3, 2, 1];
    const song = batch(
      Array.from({ length: 20000 }, (_, i) => {
        const f = order[i % 8];
        return event([60, 62, 64, 65, 67][f], i * 0.2, (f + 1) as Finger);
      }),
    );
    const source = assignments(song);
    expect(source.notes).toHaveLength(20000);
    const start = performance.now();
    prepare(song, source);
    // About 0.1 s. Searching the rest of the song for each note took over 5 s.
    expect(performance.now() - start).toBeLessThan(2000);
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

describe("Next finger lights", () => {
  function guide(
    notes: Note[],
    selection = notes,
    practice = new Practice(selection),
  ) {
    const source = assignments(batch(notes), selection);
    const down = new Set<number>();
    const frame = (
      time: number,
      changes: Partial<Parameters<typeof nextFingers>[2]> = {},
    ) =>
      nextFingers(source, practice, {
        time,
        scoreTime: time,
        mode: "listen",
        playing: true,
        speed: 1,
        down,
        reducedMotion: false,
        ...changes,
      });
    const lit = (...args: Parameters<typeof frame>) =>
      frame(...args)?.flatMap((v, i) =>
        v ? [i < 5 ? "L" + (i + 1) : "R" + (i - 4)] : [],
      ) ?? [];
    return { frame, lit, practice, down };
  }

  it("follows the next attack at speed, including a paused seek and a sustained note", () => {
    const { frame, lit } = guide([
      event(60, 1, 1, "right", 1),
      event(62, 1.25, 2),
    ]);
    expect(lit(0.6, { speed: 0.5 })).toEqual([]);
    expect(lit(0.45, { speed: 1.4 })).toEqual(["R1"]);
    expect(frame(0.56)?.[5]).toBeCloseTo(0.5);
    expect(frame(0.56, { reducedMotion: true })?.[5]).toBe(1);
    expect(lit(1, { playing: false })).toEqual(["R1"]);
    expect(lit(1)).toEqual(["R2"]);
    expect(lit(1.25)).toEqual([]);
    expect(lit(0.9)).toEqual(["R1"]);
  });

  it("follows Wait through a wrong note, partial chord, early release and repeated pitch", () => {
    const { lit, practice, down } = guide([
      event(48, 0, 5, "left"),
      event(60, 0, 1),
      event(64, 0, 3),
      event(60, 0.3, 1),
    ]);
    const press = (pitch: number) => {
      down.add(pitch);
      practice.input(pitch, 0, "wait", 0.2, 1, down);
    };
    const show = () => lit(0, { mode: "wait" });
    press(62);
    expect(show()).toEqual(["L5", "R1", "R3"]);
    press(60);
    expect(show()).toEqual(["L5", "R3"]);
    down.delete(60);
    expect(show()).toEqual(["L5", "R1", "R3"]);
    press(48);
    press(60);
    press(64);
    expect(show()).toEqual(["R1"]);
  });

  it("only prompts the remaining Rhythm notes after early hits", () => {
    const { lit, practice, down } = guide([
      event(60, 1, 1),
      event(64, 1, 3),
      event(67, 1.3, 5),
    ]);
    practice.input(60, 0.95, "rhythm", 0.2, 1, down);
    expect(lit(0.95, { mode: "rhythm" })).toEqual(["R3"]);
    practice.input(64, 0.95, "rhythm", 0.2, 1, down);
    expect(lit(0.95, { mode: "rhythm" })).toEqual(["R5"]);
  });

  it("never guesses a missing assignment or cues accompaniment", () => {
    const left = event(48, 1, 5, "left");
    const right = event(60, 1, 1);
    const missing = { ...event(62, 1.15, 2, "right", 0.04), finger: undefined };
    const later = event(65, 1.3, 4);
    const notes = [left, right, missing, later];
    const selection = [right, missing, later];
    const { lit } = guide(notes, selection);
    const song = batch(notes);
    const plan = prepare(song, assignments(song, selection));
    expect(demonstration(plan, 1.2, true, new Set())[1]).toBeDefined();
    expect(lit(0.85)).toEqual(["R1"]);
    expect(lit(1.1)).toEqual([]);
    expect(lit(1.2)).toEqual(["R4"]);
  });

  it("respects passage boundaries and resets the Wait cue when a loop wraps", () => {
    const first = event(60, 1, 1);
    const notes = [first, event(64, 2, 3)];
    const practice = new Practice([first], [1, 2]);
    const { lit } = guide(notes, notes, practice);
    practice.input(60, 1, "wait", 0.2, 1, new Set([60]));
    expect(lit(1.8, { mode: "wait" })).toEqual([]);
    expect(lit(1.8, { playing: false })).toEqual([]);
    practice.wrap();
    expect(lit(1, { mode: "wait" })).toEqual(["R1"]);
  });

  it.each(["listen", "rhythm"] as const)(
    "previews the first attack across the loop boundary in %s",
    (mode) => {
      const notes = [event(60, 1, 1), event(64, 1.3, 3)];
      const { lit } = guide(notes, notes, new Practice(notes, [1, 2]));
      expect(lit(1.8, { mode, speed: 0.25 })).toEqual([]);
      expect(lit(1.8, { mode, playing: false })).toEqual([]);
      expect(lit(1.8, { mode })).toEqual(["R1"]);
      expect(lit(1, { mode })).toEqual(["R3"]);
    },
  );

  it("keeps early Rhythm credit separate for each pass of a loop", () => {
    const notes = [event(60, 1.05, 1), event(64, 1.05, 3), event(67, 1.3, 5)];
    const { lit, practice, down } = guide(
      notes,
      notes,
      new Practice(notes, [1, 2]),
    );
    const mode = "rhythm";
    practice.input(60, 1.05, mode, 0.2, 1, down);
    expect(lit(1.9, { mode })).toEqual(["R1", "R3"]);
    // The audio clock can wrap one frame before the scoring tick.
    expect(lit(1.005, { mode, scoreTime: 1.99 })).toEqual(["R1", "R3"]);
    practice.input(60, 1.95, mode, 0.2, 1, down);
    expect(lit(1.95, { mode })).toEqual(["R3"]);
    expect(lit(1.005, { mode, scoreTime: 1.99 })).toEqual(["R3"]);
    practice.wrap();
    expect(lit(1, { mode })).toEqual(["R3"]);
    practice.input(64, 1.05, mode, 0.2, 1, down);
    practice.input(60, 1.95, mode, 0.2, 1, down);
    practice.input(64, 1.96, mode, 0.2, 1, down);
    expect(lit(1.96, { mode })).toEqual(["R5"]);
  });
});
