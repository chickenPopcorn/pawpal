import type { buildScore, ScoreNote } from "./notation";
import type { Song, Note } from "./song";

export const LINE_HEIGHT = 278;
export type Score = ReturnType<typeof buildScore>;
export type Staff = "left" | "right";
// 48 divisions per quarter gives both straight 32nds and eighth triplets
// exact integer positions. Only the printed copy is quantized.
const Q = 48;
export interface StaffEvent {
  offset: number;
  notes: Note[];
  duration: string;
  dotted: boolean;
  triplet: boolean;
  tied: Note[];
  outgoing: Note[];
}
export interface Measure {
  number: number;
  start: number;
  length: number;
  numerator: number;
  denominator: number;
  right: StaffEvent[];
  left: StaffEvent[];
  width: number;
  octaveUp: boolean;
  octaveDown: boolean;
}

function units(beats: number) {
  const raw = beats * Q;
  if (Math.abs(raw - Math.round(raw / 16) * 16) < 0.001) return Math.round(raw);
  return Math.round(raw / 6) * 6;
}
const sizes = [192, 144, 96, 72, 48, 36, 24, 18, 12, 9, 6, 3];

function voice(notes: ScoreNote[], length: number, carry: Map<Note, number>) {
  const out: StaffEvent[] = [];
  const end = units(length);
  const groups = new Map<number, ScoreNote[]>();
  for (const item of notes) {
    const offset = Math.min(end - 6, units(item.offset));
    const chord = groups.get(offset) ?? [];
    chord.push(item);
    groups.set(offset, chord);
  }
  const starts = [...groups.keys()].sort((a, b) => a - b);
  const triplets = new Set<number>();
  for (const [i, start] of starts.entries()) {
    if (start % Q !== 0 || !groups.has(start + 16) || !groups.has(start + 32))
      continue;
    if (
      starts[i + 1] !== start + 16 ||
      starts[i + 2] !== start + 32 ||
      (starts[i + 3] ?? end) < start + Q
    )
      throw Error("Unsupported mixed triplet");
    for (const t of [start, start + 16, start + 32]) triplets.add(t);
  }

  // A continuation can share a stem with a new attack, but only the new
  // pitch is a seek target. Keep the original Note identity through ties.
  const spans = Array.from(carry, ([note, until]) => ({
    note,
    start: 0,
    until,
    continued: true,
  }));
  carry.clear();
  for (const [i, start] of starts.entries()) {
    const chord = groups.get(start)!;
    const next = starts[i + 1] ?? end;
    const held = Math.max(...chord.map((n) => units(n.duration)));
    const stop = triplets.has(start)
      ? start + 16
      : Math.min(next, start + Math.max(6, held));
    for (const item of chord) {
      const { note } = item;
      // Re-striking the same key ends the previous written sustain.
      for (const prior of spans)
        if (
          prior.note.pitch === note.pitch &&
          (prior.start < start || prior.continued)
        )
          prior.until = Math.min(prior.until, start);
      const release = start + units(item.duration);
      const until = release > end ? release : stop;
      spans.push({ note, start, until, continued: false });
    }
  }
  for (const { note, until } of spans)
    if (until > end) carry.set(note, until - end);
  const boundaries = new Set([0, end]);
  for (const { start, until } of spans) {
    boundaries.add(start);
    if (until < end) boundaries.add(until);
  }
  let cursor = 0;
  for (const to of [...boundaries].sort((a, b) => a - b)) {
    while (cursor < to) {
      const active = spans.filter((s) => s.start <= cursor && s.until > cursor);
      const pitches = active
        .map((s) => s.note)
        .sort((a, b) => a.pitch - b.pitch);
      const tied = active
        .filter((s) => s.continued || s.start < cursor)
        .map((s) => s.note);
      const triplet = triplets.has(cursor);
      const span = triplet ? 16 : sizes.find((n) => n <= to - cursor);
      if (!span || cursor + span > to) throw Error("Unsupported subdivision");
      const dotted = !triplet && [144, 72, 36, 18, 9].includes(span);
      const value = triplet ? 8 : (Q * 4 * (dotted ? 1.5 : 1)) / span;
      out.push({
        offset: cursor / Q,
        notes: pitches,
        duration: String(value),
        dotted,
        triplet,
        tied,
        outgoing: [],
      });
      cursor += span;
    }
  }
  return out;
}

export function planMeasures(score: Score, song: Song): Measure[] {
  const hands = new Map(song.tracks.map((t) => [t.id, t.hand]));
  // The guide stays available for unusually long, dense or irregular imports.
  if (score.measureCount > 2000) throw Error("Score too long");
  const carry = {
    left: new Map<Note, number>(),
    right: new Map<Note, number>(),
  };
  const measures: Measure[] = [];
  for (let index = 0; index < score.measureCount; index++) {
    const bar = score.meter.measureAt(index);
    const notes = score.measures.get(index) ?? [];
    if (
      notes.length + carry.left.size + carry.right.size > 128 ||
      bar.length > 16 ||
      bar.length < 0.125 ||
      Math.abs(units(bar.length) / Q - bar.length) > 1e-5
    )
      throw Error("Unsupported measure");
    const staff = (hand: Staff) =>
      voice(
        notes.filter((item) => hands.get(item.note.track) === hand),
        bar.length,
        carry[hand],
      );
    const right = staff("right"),
      left = staff("left");
    const previous = measures.at(-1);
    if (previous) {
      previous.right.at(-1)!.outgoing = right[0].tied;
      previous.left.at(-1)!.outgoing = left[0].tied;
    }
    const columns = new Set([...right, ...left].map((event) => event.offset))
      .size;
    const accidentals = notes.filter((n) =>
      [1, 3, 6, 8, 10].includes(n.note.pitch % 12),
    ).length;
    const width = 100 + columns * 20 + Math.min(12, accidentals) * 8;
    const pitches = right.flatMap((e) => e.notes.map((n) => n.pitch));
    // Reserve octave notation for a high passage, not an isolated ledger note.
    const octaveUp = Math.min(...pitches) >= 72 && Math.max(...pitches) >= 89;
    const octaveDown = left.some((e) => e.notes.some((n) => n.pitch < 29));
    measures.push({
      octaveUp,
      octaveDown,
      number: index + 1,
      start: bar.start,
      length: bar.length,
      numerator: bar.numerator,
      denominator: bar.denominator,
      right,
      left,
      width,
    });
  }
  return measures;
}

export function scoreLines(measures: Measure[], width: number) {
  const lines: Measure[][] = [];
  let used = 0;
  for (const bar of measures) {
    const line = lines.at(-1);
    if (!line || line.length >= 4 || used + bar.width > width - 120) {
      lines.push([bar]);
      used = bar.width;
    } else {
      line.push(bar);
      used += bar.width;
    }
  }
  return lines;
}

export interface Point {
  beat: number;
  x: number;
}
/** Interpolate on the actual columns from the engraver, in either direction. */
export function interpolate(points: Point[], key: "beat" | "x", value: number) {
  const other = key === "beat" ? "x" : "beat";
  const i = points.findIndex((p) => p[key] >= value);
  if (i <= 0) return (i === 0 ? points[0] : points[points.length - 1])[other];
  const a = points[i - 1],
    b = points[i];
  return (
    a[other] + ((value - a[key]) / (b[key] - a[key])) * (b[other] - a[other])
  );
}
