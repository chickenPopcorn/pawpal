// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Element as VexElement } from "vexflow/core";
import { buildScore } from "../src/notation";
import { makePaper } from "../src/engrave";
import {
  planMeasures,
  scoreLines,
  interpolate,
  LINE_HEIGHT,
} from "../src/scorePlan";
import type { Song, Note } from "../src/song";

// Deterministic text widths for the SVG layout tests. Real font metrics and
// pointer coordinates are checked in the Chromium suite.
beforeAll(() => {
  VexElement.setTextMeasurementCanvas({
    getContext: () => ({
      measureText: () => ({
        width: 10,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: 10,
        actualBoundingBoxAscent: 7,
        actualBoundingBoxDescent: 3,
      }),
    }),
  } as unknown as HTMLCanvasElement);
});
afterAll(() =>
  VexElement.setTextMeasurementCanvas(document.createElement("canvas")),
);
function makeNote(pitch: number, start: number, beats = 1, track = 1): Note {
  return {
    id: [pitch, start, track].join("-"),
    track,
    channel: track,
    pitch,
    start,
    end: start + beats,
    soundEnd: start + beats,
    notatedBeats: beats,
    velocity: 0.7,
  };
}
function piece(notes: Note[]): Song {
  return {
    id: "practice-study",
    title: "Practice study",
    library: { book: "movies" },
    ppq: 480,
    tempos: [{ tick: 0, microseconds: 1000000 }],
    notes,
    tracks: [
      { id: 1, hand: "right", count: notes.length, name: "Treble" },
      { id: 2, hand: "left", count: 0, name: "Bass" },
    ],
    duration: Math.max(...notes.map((n) => n.end)),
    warnings: [],
  };
}
describe("engraved solo scores", () => {
  it("combines simultaneous pitches, fills rests and preserves attacks without changing performance data", () => {
    const song = piece([
      makeNote(48, 0, 2, 2),
      makeNote(70, 0, 0.5),
      makeNote(65, 0, 0.5),
      makeNote(69, 0.5, 1.5),
      makeNote(72, 3, 1),
    ]);
    const original = structuredClone(song);
    const [bar] = planMeasures(buildScore(song), song);
    expect(
      bar.right.map((e) => [e.offset, e.notes.length, e.duration, e.dotted]),
    ).toEqual([
      [0, 2, "8", false],
      [0.5, 1, "4", true],
      [2, 0, "4", false],
      [3, 1, "4", false],
    ]);
    expect(bar.left.map((e) => e.notes.length)).toEqual([1, 0]);
    expect(song).toEqual(original);
  });
  it("uses complete triplets and ties for nonstandard spans", () => {
    const song = piece(
      [0, 1, 2]
        .map((n) => makeNote(62 + n, n / 3, 1 / 3))
        .concat(makeNote(70, 1, 1.25), makeNote(64, 2.25, 0.75)),
    );
    const [bar] = planMeasures(buildScore(song), song);
    expect(bar.right.filter((e) => e.triplet)).toHaveLength(3);
    expect(bar.right.filter((e) => e.tied.length)).toHaveLength(1);
    const paper = makePaper(buildScore(song), song);
    const page = paper.page(paper.layout(820)[0], 820);
    expect(page.svg.querySelectorAll("[data-note-id]")).toHaveLength(5);
  });
  it("displays shared chord beams, accidentals, articulation, and octave lines", () => {
    const song = piece(
      Array.from({ length: 32 }, (_, n) => [
        makeNote(85, n / 2, 0.5),
        { ...makeNote(96, n / 2, 0.5), staccato: n === 2 },
      ]).flat(),
    );
    const paper = makePaper(buildScore(song), song);
    const systems = paper.layout(820);
    expect(systems.length).toBe(2);
    const page = paper.page(systems[0], 820);
    const next = paper.page(systems[1], 820);
    expect(page.height).toBe(LINE_HEIGHT);
    expect(next.height).toBe(LINE_HEIGHT);
    expect(page.svg.querySelectorAll(".vf-stavenote")).toHaveLength(18);
    expect(page.heads).toHaveLength(32);
    expect(page.svg.querySelector(".engraved-octave")?.textContent).toBe("8va");
    expect(page.svg.querySelector(".vf-beam")).not.toBeNull();
    expect(page.time(0)).toBe(0);
    expect(page.time(1000)).toBe(8);
    expect(next.time(0)).toBe(8);
    expect(next.time(1000)).toBe(16);
    for (const beat of [0, 1, 1.2, 3.5, 4, 6.125, 8, 10.25, 15.5]) {
      const system = beat < 8 ? page : next;
      expect(system.time(system.cursor(beat))).toBeCloseTo(beat);
    }
    expect(paper.page(systems[0], 820).svg).toBe(page.svg);
  });
  it("keeps the bar number above an octave marking that starts mid-system", () => {
    const song = piece([makeNote(66, 0), makeNote(96, 4)]);
    const paper = makePaper(buildScore(song), song);
    const { svg } = paper.page(paper.layout(900)[0], 900);
    const label = svg.querySelectorAll(".engraved-number")[1];
    const octave = svg.querySelector(".engraved-octave")!;
    expect(label.textContent).toBe("2");
    expect(octave.textContent).toBe("8va");
    expect(
      Number(octave.getAttribute("x")) - Number(label.getAttribute("x")),
    ).toBeGreaterThan(12);
    expect(Number(label.getAttribute("y"))).toBeLessThan(
      Number(octave.getAttribute("y")),
    );
  });
  it("limits the visible line length and preserves every bar across layout changes", () => {
    const song = piece([makeNote(60, 0), makeNote(65, 43)]);
    const plan = planMeasures(buildScore(song), song);
    for (const w of [400, 800, 1600]) {
      const lines = scoreLines(plan, w);
      expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(
        4,
      );
      expect(lines.flat()).toEqual(plan);
    }
    const paper = makePaper(buildScore(song), song);
    const lines = paper.layout(340);
    for (const line of lines) {
      const page = paper.page(line, 340);
      expect(page.points[0].beat).toBe(line[0].start);
    }
  });
  it("uses a safe fallback for extreme imports", () => {
    const song = piece([makeNote(60, 9000)]);
    expect(() => planMeasures(buildScore(song), song)).toThrow(/long/);
    const dense = piece(Array.from({ length: 129 }, () => makeNote(60, 0)));
    expect(() => planMeasures(buildScore(dense), dense)).toThrow(/measure/);
  });
  it("inverts the cursor over unequal column spacing", () => {
    const points = [
      { beat: 0, x: 80 },
      { beat: 0.25, x: 115 },
      { beat: 1, x: 165 },
    ];
    expect(interpolate(points, "x", 10)).toBe(0);
    expect(interpolate(points, "beat", 2)).toBe(165);
    expect(interpolate(points, "x", 140)).toBeCloseTo(0.625);
  });
  it("keeps sustained pitches through barlines, new attacks and system changes", () => {
    const held = makeNote(60, 3, 6);
    const song = piece([held, makeNote(65, 4, 1), makeNote(67, 8.5, 0.5)]);
    const score = buildScore(song);
    const bars = planMeasures(score, song);
    expect(bars[1].right[0].notes).toContain(held);
    expect(bars[2].right[0].notes).toContain(held);
    expect(bars[2].right.find((e) => e.offset === 1)?.notes).toEqual([]);
    const paper = makePaper(score, song);
    for (const width of [450, 1400]) {
      const lines = paper.layout(width);
      const rows = lines.map((line) => paper.page(line, width));
      const targets = rows.flatMap((r) =>
        Array.from(r.svg.querySelectorAll("[data-note-id]"), (n) =>
          n.getAttribute("data-note-id"),
        ),
      );
      expect(targets.sort()).toEqual(song.notes.map((n) => n.id).sort());
      for (const row of rows) {
        expect(row.svg.querySelector(".vf-stavetie")).not.toBeNull();
        expect(row.svg.outerHTML).not.toContain("NaN");
      }
    }
  });
  it("falls back instead of skipping an intervening attack in a triplet", () => {
    for (const extra of [0.125, 0.5, 0.875]) {
      const song = piece(
        [0, extra, 1 / 3, 2 / 3].map((t, i) => makeNote(61 + i, t, 1 / 3)),
      );
      expect(() => planMeasures(buildScore(song), song)).toThrow(/triplet/);
    }
  });
  it("keeps A0 visible and seekable on the bass staff", () => {
    const song = piece([makeNote(21, 0, 1, 2)]);
    const paper = makePaper(buildScore(song), song);
    const { svg } = paper.page(paper.layout(840)[0], 840);
    const target = svg.querySelector("[data-note-id]")!;
    expect(
      Number(target.getAttribute("y")) + Number(target.getAttribute("height")),
    ).toBeLessThan(LINE_HEIGHT);
    expect(svg.querySelector(".engraved-octave")?.textContent).toBe("8vb");
  });
  it("ends a carried pitch when the same key is attacked again", () => {
    const original = makeNote(60, 3, 3),
      next = makeNote(60, 4, 1);
    const song = piece([original, next]);
    const [a, b] = planMeasures(buildScore(song), song);
    expect(a.right.at(-1)?.outgoing).toEqual([]);
    expect(b.right[0].notes).toEqual([next]);
    expect(b.right[0].tied).toEqual([]);
  });
  it("uses the guide for a spread outside the available ledger space", () => {
    const song = piece([makeNote(60, 0), makeNote(108, 2)]);
    const paper = makePaper(buildScore(song), song);
    expect(() => paper.page(paper.layout(840)[0], 840)).toThrow(/staff area/);
  });
});
