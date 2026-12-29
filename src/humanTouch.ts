import { createMeterMap } from "./notation";
import { createBeatClock, lastIndexAtOrBefore } from "./timeline";
import type { Note, PedalSpan, Song } from "./song";

/**
 * The library's songs have even loudness, exact timing and no pedal, which
 * sounds like a machine. This gives playback the small differences of a
 * pianist: phrases that swell and fade, a melody above its accompaniment,
 * onsets a few milliseconds off the beat, and a legato pedal.
 *
 * Only what sounds changes. The song itself is never altered, so the score,
 * the falling notes, Wait gates and scoring all keep the written notes. The
 * variation is drawn from the song's id: a song sounds the same every time.
 */

/** What playback sounds. */
export interface Playback {
  notes: readonly Note[];
  pedals: readonly PedalSpan[];
  /** Set when notes move off the beat or ring under the added pedal. */
  touch?: {
    /** The playback speed the notes are timed for. */
    speed: number;
    /**
     * Where each note's sound ends as written, by id. A pass that begins
     * after that leaves the note out, though the added pedal still holds it.
     */
    writtenEnds: ReadonlyMap<string, number>;
  };
}
export interface TouchOptions {
  /** Move onsets off the beat. Without it, notes keep their written times. */
  timing: boolean;
  /** Add the pedal, for a piece that takes one. */
  pedal: boolean;
  /** Playback speed. Timing differences last as long at any speed. */
  speed: number;
  /** The part of the song to play. Its notes stay inside it. */
  passage?: readonly [number, number] | null;
}

/** Books of pieces for pianists who pedal. Beginner pieces are played without. */
const PEDALLED_BOOKS: readonly unknown[] = ["movies", "classical"];
/** Rubato and phrasing breathe over this many bars. */
const PHRASE_BARS = 4;
/** Two onsets this close are written together, and two beats are the same. */
const SAME_TIME = 1e-6;
/** How far off a beat, in beats or bars, a note still counts as on it. */
const ON_BEAT = 1e-3;
/** Neighbouring strings blur under the pedal below this pitch, C5. */
const BLUR_BELOW = 72;
/** A silence this long, in beats, is a rest: the pedal lifts for it. */
const REST_BEATS = 0.45;

// Seconds, as heard at any playback speed.
/** The longest a phrase runs ahead of the beat, and its share of the phrase. */
const RUBATO_SECONDS = 0.06;
const RUBATO_SHARE = 0.008;
/** How far apart the notes of a chord land. */
const SPREAD_SECONDS = 0.007;
/** How far the accompaniment follows the melody. */
const FOLLOW_SECONDS = 0.009;
/** The breath before a new phrase. */
const BREATH_SECONDS = 0.012;
/** How far a connected note reaches into the next. */
const LEGATO_SECONDS = 0.025;
/** A key comes up this long before it is struck again. */
const KEY_UP_SECONDS = 0.02;
const SHORTEST_SECONDS = 0.03;
/** The pedal goes down after a strike and lifts just after the next. */
const PEDAL_DOWN_SECONDS = 0.09;
const PEDAL_LIFT_SECONDS = 0.02;
const SHORTEST_PEDAL_SECONDS = 0.05;
const LAST_PEDAL_SECONDS = 0.4;

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));
const fraction = (value: number) => value - Math.floor(value);

/** A repeatable random source: FNV-1a of `seed` feeding mulberry32. */
function createRandom(seed: string) {
  let state = 2166136261;
  for (const char of seed)
    state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  state >>>= 0;
  const uniform = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** Normally distributed around 0, within two standard deviations. */
  return () =>
    clamp(
      Math.sqrt(-2 * Math.log(1 - uniform())) *
        Math.cos(2 * Math.PI * uniform()),
      -2,
      2,
    );
}

/** What the touch does to one note, before playback's speed is known. */
interface Touch {
  velocity: number;
  /** How much later the note lands, in seconds as heard. */
  shift: number;
  /** The onset this note is connected to, in song time. */
  legatoTo?: number;
}
/** A beat where the pedal changes, and the notes struck on it. */
interface PedalChange {
  time: number;
  struck: readonly string[];
  /** Where a rest before the next change begins. */
  rest?: number;
}

/** Notes grouped by `key`, in order of first appearance. */
function groupBy<K>(notes: readonly Note[], key: (note: Note) => K) {
  const groups = new Map<K, Note[]>();
  for (const note of notes) {
    const group = groups.get(key(note));
    if (group) group.push(note);
    else groups.set(key(note), [note]);
  }
  return groups;
}

/**
 * The human touch for a song's played hands and, with Duet on, its teacher
 * part. Null for a song with its own pedal: that is a performance already.
 */
export function createHumanTouch(song: Song, duet: readonly Note[] = []) {
  if (song.pedals?.length) return null;
  const hands = new Map(song.tracks.map((track) => [track.id, track.hand]));
  const student = song.notes.filter((note) => {
    const hand = hands.get(note.track);
    return hand === "left" || hand === "right";
  });
  const all = [...student, ...duet].sort((a, b) => a.start - b.start);
  const clock = createBeatClock(song.ppq, song.tempos);
  const meter = createMeterMap(song);
  const beatOf = (time: number) => clock.at(time) - meter.leadIn;
  const timeOf = (beat: number) => clock.time(beat + meter.leadIn);

  const touches = new Map<string, Touch>();
  const random = createRandom(song.id);
  /** How far into its phrase `time` is, from 0 up to 1. */
  const inPhrase = (time: number) =>
    fraction(meter.coordinate(beatOf(time + SAME_TIME)) / PHRASE_BARS);
  /** A phrase moves on ahead of the beat and is back on it at each end. */
  const rubato = (time: number) => {
    const phrase = Math.floor(
      meter.coordinate(beatOf(time + SAME_TIME)) / PHRASE_BARS,
    );
    const seconds =
      timeOf(meter.beatAt((phrase + 1) * PHRASE_BARS)) -
      timeOf(meter.beatAt(phrase * PHRASE_BARS));
    return (
      -Math.min(RUBATO_SECONDS, seconds * RUBATO_SHARE) *
      Math.sin(Math.PI * inPhrase(time) ** 1.35)
    );
  };
  const touchHand = (
    hand: "left" | "right" | "duet",
    notes: readonly Note[],
  ) => {
    const chords = groupBy(notes, (note) => note.start);
    const starts = [...chords.keys()].sort((a, b) => a - b);
    // A hand wanders slowly. Each note on its own would sound like jitter.
    let drift = 0,
      loudness = 0,
      centre: number | undefined;
    starts.forEach((start, index) => {
      const chord = chords.get(start)!.sort((a, b) => a.pitch - b.pitch);
      const low = chord[0].pitch,
        top = chord.at(-1)!.pitch,
        middle = (low + top) / 2;
      centre = centre === undefined ? middle : centre * 0.85 + middle * 0.15;
      drift = drift * 0.7 + random() * 0.0045;
      loudness = loudness * 0.6 + random() * 0.022;
      const phrase = inPhrase(start),
        beat = beatOf(start),
        inBar = fraction(meter.coordinate(beat) + SAME_TIME),
        onBar = inBar < ON_BEAT,
        onHalf = Math.abs(inBar - 0.5) < ON_BEAT,
        onBeat = Math.abs(beat - Math.round(beat)) < ON_BEAT;
      const swell = 0.13 * (Math.sin(Math.PI * phrase ** 1.15) - 0.55);
      const accent = onBar ? 0.06 : onHalf ? 0.025 : onBeat ? 0 : -0.055;
      const next = starts[index + 1] as number | undefined;
      chord.forEach((note, position) => {
        const melody = hand === "right" && note.pitch === top,
          bass = hand === "left" && note.pitch === low;
        const contour = clamp((note.pitch - centre!) * 0.011, -0.08, 0.08);
        const role = melody
          ? 0.04
          : bass && onBar
            ? 0.03
            : hand === "right"
              ? -0.13
              : -0.05;
        // No note of a chord may vanish, nor a silent one sound.
        const change = clamp(
          1 + swell + accent + contour + role + loudness + random() * 0.012,
          0.5,
          1.5,
        );
        // The melody lands first, the bass of an accompaniment likewise.
        const after = hand === "right" ? chord.length - 1 - position : position;
        const breath = onBar && phrase < 0.02 && index > 0 ? BREATH_SECONDS : 0;
        const connected =
          !note.staccato &&
          next !== undefined &&
          Math.abs(clock.at(next) - clock.at(note.end)) < 0.09 &&
          !chords.get(next)!.some((other) => other.pitch === note.pitch);
        touches.set(note.id, {
          velocity:
            note.velocity > 0
              ? clamp(
                  note.velocity * change,
                  Math.min(0.12, note.velocity),
                  0.98,
                )
              : note.velocity,
          shift:
            rubato(start) +
            drift +
            after * SPREAD_SECONDS +
            (hand === "right" ? 0 : FOLLOW_SECONDS) +
            breath,
          legatoTo: connected ? next : undefined,
        });
      });
    });
  };
  for (const [hand, notes] of groupBy(student, (note) => hands.get(note.track)))
    touchHand(hand as "left" | "right", notes);
  touchHand("duet", duet);
  // Two parts that strike one key together strike it once.
  for (const strike of groupBy(all, (n) => `${n.pitch}:${n.start}`).values())
    for (const note of strike.slice(1))
      touches.get(note.id)!.shift = touches.get(strike[0].id)!.shift;

  const pedalled = PEDALLED_BOOKS.includes(song.library?.book);
  const changes = pedalled ? pedalChanges(all, meter, beatOf, timeOf) : [];
  const songEnd = all.reduce((last, note) => Math.max(last, note.end), 0);

  /** `notes`, which are among the song's played ones, as playback sounds them. */
  return (
    notes: readonly Note[],
    { timing, pedal, speed, passage }: TouchOptions,
  ): Playback => {
    // Song time runs at `speed`, so this is `seconds` as heard.
    const heard = (seconds: number) => seconds * speed;
    const written = [...notes].sort((a, b) => a.start - b.start);
    const [from, to] = passage ?? [0, song.duration];
    // Notes written one after another are never heard the other way round.
    let onset = -Infinity,
      earliest = -Infinity,
      latest = -Infinity;
    const played = written.map((note) => {
      const { velocity, shift, legatoTo } = touches.get(note.id)!;
      if (!timing) return { ...note, velocity };
      if (note.start > onset + SAME_TIME) {
        onset = note.start;
        earliest = latest;
      }
      let start = Math.max(note.start + heard(shift), earliest, 0);
      // A note stays in its passage, and one from after it stays out.
      if (note.start >= to) start = Math.max(start, to);
      else if (note.start >= from)
        start = clamp(
          start,
          from,
          Math.max(note.start, to - heard(SHORTEST_SECONDS)),
        );
      latest = Math.max(latest, start);
      const moved = start - note.start,
        end =
          (legatoTo === undefined
            ? note.end
            : legatoTo + heard(LEGATO_SECONDS)) + moved;
      return {
        ...note,
        velocity,
        start,
        end,
        soundEnd: Math.max(note.soundEnd + moved, end),
      };
    });
    if (timing) {
      const keys = new Map<string, Note>();
      for (const note of [...played].sort((a, b) => a.start - b.start)) {
        const key = `${note.track}:${note.pitch}`,
          before = keys.get(key),
          up = note.start - heard(KEY_UP_SECONDS);
        if (before && before.end > up)
          before.end = before.soundEnd = Math.max(
            before.start + heard(SHORTEST_SECONDS),
            up,
          );
        keys.set(key, note);
      }
    }
    const pedals = pedal ? press(changes, played, heard, songEnd) : [];
    const byId = new Map(played.map((note) => [note.id, note]));
    return {
      notes: notes.map((note) => byId.get(note.id)!),
      pedals,
      touch:
        timing || pedal
          ? {
              speed,
              writtenEnds: new Map(notes.map((n) => [n.id, n.soundEnd])),
            }
          : undefined,
    };
  };
}

/** A semitone, a tone, or a minor ninth between two of the keys blurs. */
const clashes = (held: readonly number[], struck: readonly number[]) =>
  held.some((a) =>
    struck.some(
      (b) =>
        Math.min(a, b) < BLUR_BELOW && [1, 2, 13].includes(Math.abs(a - b)),
    ),
  );

/**
 * Where a legato pedal changes: at each bar, after a rest, and at any beat
 * whose notes would blur with those the pedal already holds.
 */
function pedalChanges(
  notes: readonly Note[],
  meter: ReturnType<typeof createMeterMap>,
  beatOf: (time: number) => number,
  timeOf: (beat: number) => number,
): PedalChange[] {
  const rests: { start: number; end: number }[] = [];
  let sounding = notes.length ? notes[0].end : 0;
  for (const note of notes) {
    if (beatOf(note.start) - beatOf(sounding) >= REST_BEATS)
      rests.push({ start: sounding, end: note.start });
    sounding = Math.max(sounding, note.end);
  }
  const changes: PedalChange[] = [];
  let held: number[] = [],
    index = 0,
    beat = notes.length ? Math.floor(beatOf(notes[0].start) + ON_BEAT) : 0;
  while (index < notes.length) {
    // Quarter-note beats from each bar's start; the last can be shorter.
    const bar = beat < 0 ? undefined : meter.at(beat),
      next = bar ? Math.min(beat + 1, bar.end) : beat + 1,
      time = timeOf(beat),
      end = timeOf(next) - SAME_TIME;
    const struck: Note[] = [];
    for (; index < notes.length && notes[index].start < end; index++)
      struck.push(notes[index]);
    if (struck.length) {
      const pitches = [...new Set(struck.map((note) => note.pitch))];
      const previous = changes.at(-1);
      // A rest since the last change has already lifted the pedal.
      const rest =
        previous &&
        rests.find((r) => r.start > previous.time && r.end < end)?.start;
      if (rest !== undefined && previous) previous.rest ??= rest;
      if (
        !previous ||
        rest !== undefined ||
        (bar && bar.offset < ON_BEAT) ||
        clashes(held, pitches)
      ) {
        changes.push({
          time,
          struck: struck
            .filter((note) => Math.abs(note.start - time) < ON_BEAT)
            .map((note) => note.id),
        });
        held = pitches;
      } else held.push(...pitches);
    }
    beat = next;
  }
  return changes;
}

/**
 * Press the pedal at each change, and let it hold the notes let go under it.
 * Each presses just after its notes are struck and lifts just after the next
 * ones are, so harmonies connect without mixing.
 */
function press(
  changes: readonly PedalChange[],
  notes: Note[],
  heard: (seconds: number) => number,
  songEnd: number,
): PedalSpan[] {
  if (!changes.length || !notes.length) return [];
  const starts = new Map(notes.map((note) => [note.id, note.start]));
  /** Where a change's first note lands. */
  const strike = ({ time, struck }: PedalChange) => {
    const landed = struck.flatMap((id) => starts.get(id) ?? []);
    return landed.length ? Math.min(...landed) : time;
  };
  const spans: { start: number; end: number }[] = [];
  changes.forEach((change, index) => {
    const next = changes[index + 1] as PedalChange | undefined;
    const start = Math.max(0, strike(change) + heard(PEDAL_DOWN_SECONDS)),
      end =
        change.rest !== undefined
          ? change.rest
          : next
            ? strike(next) + heard(PEDAL_LIFT_SECONDS)
            : songEnd + heard(LAST_PEDAL_SECONDS);
    if (end > start + heard(SHORTEST_PEDAL_SECONDS)) spans.push({ start, end });
  });
  const strikes = new Map<number, number[]>();
  for (const { pitch, start } of notes)
    strikes.set(pitch, [...(strikes.get(pitch) ?? []), start]);
  for (const list of strikes.values()) list.sort((a, b) => a - b);
  for (const note of notes) {
    // A staccato note stays short, whatever the pedal does.
    if (note.staccato) continue;
    const span = spans[lastIndexAtOrBefore(spans, "start", note.end)];
    if (!span || note.end >= span.end) continue;
    // Striking the key again replaces its sound. A strike right beside it
    // stops the ring too, so that close notes do not blur.
    const stops = [0, -2, -1, 1, 2].flatMap((step) =>
      step && Math.min(note.pitch, note.pitch + step) >= BLUR_BELOW
        ? []
        : (strikes
            .get(note.pitch + step)
            ?.find((start) => start > note.start + SAME_TIME) ?? []),
    );
    note.soundEnd = Math.max(note.end, Math.min(span.end, ...stops));
  }
  const channels = [...new Set(notes.map((note) => note.channel))];
  return channels
    .flatMap((channel) => spans.map((span) => ({ channel, ...span })))
    .sort((a, b) => a.start - b.start || a.channel - b.channel);
}
