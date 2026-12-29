import { describe, expect, it } from "vitest";
import { createHumanTouch, type TouchOptions } from "../src/humanTouch";
import type { Note, Song } from "../src/song";
import { createBeatClock } from "../src/timeline";
import { fixtureLibrary } from "./fixtures/library";

/** At 120 BPM: a beat lasts half a second and a 4/4 bar two seconds. */
const BEAT = 0.5;
const RIGHT = 0,
  LEFT = 1,
  TEACHER = 2;
let count = 0;
/** A note written at `beat` for `beats`, held right up to the next one. */
const note = (
  track: number,
  pitch: number,
  beat: number,
  beats: number,
  extra: Partial<Note> = {},
): Note => ({
  id: `n${count++}`,
  pitch,
  track,
  channel: track,
  velocity: 0.6,
  start: beat * BEAT,
  end: (beat + beats) * BEAT,
  soundEnd: (beat + beats) * BEAT,
  ...extra,
});
function song(notes: Note[], extra: Partial<Song> = {}): Song {
  return {
    id: "touch-fixture",
    title: "Touch",
    ppq: 480,
    warnings: [],
    tempos: [{ tick: 0, microseconds: BEAT * 1e6 }],
    timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
    duration: Math.max(...notes.map((n) => n.end)),
    tracks: [
      { id: RIGHT, name: "Right", hand: "right", count: 1 },
      { id: LEFT, name: "Left", hand: "left", count: 1 },
    ],
    notes: [...notes].sort((a, b) => a.start - b.start),
    ...extra,
  };
}
/** Eight bars of broken C and G chords under a melody in thirds. */
function piece(extra: Partial<Song> = {}): Song {
  const notes: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const chord = bar % 2 ? [43, 50, 55, 59] : [36, 43, 48, 52];
    for (let eighth = 0; eighth < 8; eighth++)
      notes.push(
        note(
          LEFT,
          chord[[0, 1, 2, 3, 2, 3, 2, 1][eighth]],
          bar * 4 + eighth / 2,
          0.5,
        ),
      );
    for (let beat = 0; beat < 4; beat++)
      for (const pitch of bar % 2 ? [79, 83] : [76, 79])
        notes.push(note(RIGHT, pitch, bar * 4 + beat, 1));
  }
  return song(notes, extra);
}
const movie = { library: { book: "movies" as const } };
const FULL: TouchOptions = { timing: true, pedal: true, speed: 1 };
const play = (written: Song, options: Partial<TouchOptions> = {}) =>
  createHumanTouch(written)!(written.notes, { ...FULL, ...options });
/** Each written note with the one that sounds for it. */
const pairs = (written: Song, sounded: readonly Note[]) => {
  const byId = new Map(sounded.map((n) => [n.id, n]));
  return written.notes.map((n) => [n, byId.get(n.id)!] as const);
};

describe("human touch", () => {
  it.each([0.2, 1, 1.4])(
    "plays every written note, in its written order, at speed %s",
    (speed) => {
      for (const written of [piece(movie), ...fixtureLibrary()]) {
        const before = structuredClone(written);
        const { notes } = play(written, { speed });
        // The score, waterfall and scoring read the song: it must not change.
        expect(written).toEqual(before);
        expect(notes.map((n) => [n.id, n.pitch, n.track])).toEqual(
          written.notes.map((n) => [n.id, n.pitch, n.track]),
        );
        let latest = -Infinity,
          earlier = -Infinity,
          onset = -Infinity;
        for (const [n, sounded] of pairs(written, notes)) {
          expect(sounded.end).toBeGreaterThan(sounded.start);
          expect(sounded.soundEnd).toBeGreaterThanOrEqual(sounded.end);
          expect(sounded.velocity).toBeGreaterThan(0);
          expect(sounded.velocity).toBeLessThan(1);
          // As heard, an onset is never far off the beat, however slow.
          expect(Math.abs(sounded.start - n.start) / speed).toBeLessThan(0.12);
          if (n.start > onset + 1e-6) {
            earlier = latest;
            onset = n.start;
          }
          expect(sounded.start).toBeGreaterThanOrEqual(earlier);
          latest = Math.max(latest, sounded.start);
        }
      }
    },
  );

  it("never lets one hand overtake a note written before it", () => {
    // The lowest note of a spread chord lands late, just as the bass follows.
    const chord = [60, 64, 67, 72].map((pitch) => note(RIGHT, pitch, 1, 1));
    const bass = note(LEFT, 36, 1.01, 1);
    const { notes } = play(song([...chord, bass], movie), { speed: 1.4 });
    const starts = notes.map((n) => n.start);
    expect(Math.max(...starts.slice(0, 4))).toBeGreaterThan(starts[3] + 0.02);
    expect(starts[4]).toBeGreaterThanOrEqual(Math.max(...starts.slice(0, 4)));
  });

  it("varies loudness and timing, the same way each time", () => {
    const written = piece(movie);
    const { notes } = play(written);
    expect(new Set(written.notes.map((n) => n.velocity)).size).toBe(1);
    expect(
      new Set(notes.map((n) => Math.round(n.velocity * 127))).size,
    ).toBeGreaterThan(15);
    const shifts = pairs(written, notes).map(([n, s]) => s.start - n.start);
    expect(Math.max(...shifts) - Math.min(...shifts)).toBeGreaterThan(0.02);
    expect(play(written)).toEqual(play(written));
    expect(play({ ...written, id: "another" }).notes).not.toEqual(notes);
  });

  it("brings out the melody over the notes below it, and lands it first", () => {
    const written = piece(movie);
    const chords = new Map<number, Note[]>();
    for (const [n, sounded] of pairs(written, play(written).notes))
      if (n.track === RIGHT)
        chords.set(n.start, [...(chords.get(n.start) ?? []), sounded]);
    expect(chords.size).toBe(32);
    for (const [low, top] of [...chords.values()].map((c) =>
      c.sort((a, b) => a.pitch - b.pitch),
    )) {
      expect(top.velocity).toBeGreaterThan(low.velocity);
      expect(top.start).toBeLessThan(low.start);
    }
  });

  it("only changes loudness without timing and pedal", () => {
    const written = piece(movie);
    const { notes, pedals, touch } = play(written, {
      timing: false,
      pedal: false,
    });
    expect(pedals).toEqual([]);
    expect(touch).toBeUndefined();
    for (const [n, sounded] of pairs(written, notes))
      expect({ ...sounded, velocity: 0 }).toEqual({ ...n, velocity: 0 });
    expect(notes.some((n) => n.velocity !== 0.6)).toBe(true);
  });

  it("leaves silent notes silent", () => {
    const written = song([
      note(RIGHT, 60, 0, 1, { velocity: 0 }),
      note(RIGHT, 62, 1, 1, { velocity: 0.05 }),
    ]);
    const [silent, soft] = play(written).notes;
    expect(silent.velocity).toBe(0);
    expect(soft.velocity).toBeLessThan(0.08);
  });

  it("leaves a song with its own pedal as it was performed", () => {
    const pedals = [{ channel: 0, start: 0, end: 1 }];
    expect(createHumanTouch(piece({ ...movie, pedals }))).toBeNull();
    expect(createHumanTouch(piece({ ...movie, pedals: [] }))).not.toBeNull();
  });

  it("strikes a key that two parts share once", () => {
    const written = piece();
    const top = written.notes.filter((n) => n.track === RIGHT);
    const teacher = top.map((n) => ({
      ...n,
      id: `teacher-${n.id}`,
      track: TEACHER,
      channel: TEACHER,
    }));
    const { notes } = createHumanTouch(written, teacher)!(
      [...written.notes, ...teacher],
      FULL,
    );
    const starts = new Map(notes.map((n) => [n.id, n.start]));
    for (const n of top)
      expect(starts.get(`teacher-${n.id}`)).toBe(starts.get(n.id));
  });

  it("keeps a teacher's part with the student through each phrase", () => {
    const written = piece();
    const teacher = [0, 4, 8, 12, 16, 20, 24, 28].map((beat, i) =>
      note(TEACHER, 31 + (i % 2) * 7, beat + 2, 2),
    );
    const alone = play(written).notes;
    const { notes } = createHumanTouch(written, teacher)!(
      [...written.notes, ...teacher],
      FULL,
    );
    // The student part sounds the same with or without the teacher.
    expect(notes.slice(0, alone.length)).toEqual(alone);
    const starts = new Map(notes.map((n) => [n.id, n.start]));
    for (const taught of teacher) {
      const together = written.notes.find(
        (n) => n.track === LEFT && n.start === taught.start,
      )!;
      expect(
        Math.abs(starts.get(taught.id)! - starts.get(together.id)!),
      ).toBeLessThan(0.05);
    }
  });

  it("keeps its timing differences as long in seconds at any speed", () => {
    const written = piece(movie);
    const shifts = (speed: number) =>
      pairs(written, play(written, { speed }).notes)
        .slice(8)
        .map(([n, s]) => (s.start - n.start) / speed);
    const slow = shifts(0.25);
    shifts(1).forEach((shift, i) => expect(slow[i]).toBeCloseTo(shift, 6));
  });

  it("keeps a passage's notes inside it", () => {
    const written = piece(movie);
    const passage: [number, number] = [8, 16];
    const { notes } = play(written, { passage, speed: 1.4 });
    let moved = 0;
    for (const [n, sounded] of pairs(written, notes)) {
      const inside = n.start >= 8 && n.start < 16;
      if (inside) {
        expect(sounded.start).toBeGreaterThanOrEqual(8);
        expect(sounded.start).toBeLessThan(16);
        if (sounded.start !== n.start) moved++;
      } else if (n.start >= 16)
        // One just after it, landing early, would sound as a stray note.
        expect(sounded.start).toBeGreaterThanOrEqual(16);
    }
    expect(moved).toBeGreaterThan(30);
  });

  describe("pedal", () => {
    /** How long a note rings after its key comes up. */
    const ring = (n: Note) => n.soundEnd - n.end;

    it("connects each harmony of a piece for pianists who pedal", () => {
      const written = piece(movie);
      const { notes, pedals } = play(written);
      // One press for each bar's chord, on each hand's channel.
      expect(pedals).toHaveLength(16);
      const presses = pedals.filter((p) => p.channel === LEFT);
      presses.forEach((press, bar) => {
        // Down just after the bar's first notes, up just after the next's.
        expect(press.start - bar * 2).toBeGreaterThan(0.02);
        expect(press.start - bar * 2).toBeLessThan(0.18);
        expect(press.end).toBeGreaterThan(press.start + 1.5);
        if (bar) expect(press.start).toBeGreaterThan(presses[bar - 1].end);
      });
      expect(notes.filter((n) => ring(n) > 0.2).length).toBeGreaterThan(20);
    });

    it("stays up for beginner pieces and where it is not asked for", () => {
      for (const written of [piece(), ...fixtureLibrary()]) {
        const { notes, pedals } = play(written);
        expect(pedals).toEqual([]);
        expect(notes.every((n) => ring(n) === 0)).toBe(true);
      }
      expect(play(piece(movie), { pedal: false }).pedals).toEqual([]);
    });

    it("keeps staccato notes short", () => {
      const written = song(
        [
          note(LEFT, 48, 0, 4),
          note(RIGHT, 76, 1, 0.25, { staccato: true }),
          note(RIGHT, 79, 2, 0.25),
        ],
        movie,
      );
      const [, staccato, plain] = play(written).notes;
      expect(ring(staccato)).toBe(0);
      expect(staccato.end - staccato.start).toBeCloseTo(0.125);
      expect(ring(plain)).toBeGreaterThan(0.5);
    });

    it("lifts for a rest", () => {
      const written = song(
        [
          note(LEFT, 48, 0, 1),
          note(LEFT, 55, 1, 1),
          // Nothing from beat 2 up to beat 3.
          note(LEFT, 48, 3, 1),
          note(LEFT, 55, 4, 1),
        ],
        movie,
      );
      const { notes, pedals } = play(written);
      expect(notes[0].soundEnd).toBeLessThan(1.05);
      expect(notes[1].soundEnd).toBeLessThan(1.05);
      expect(pedals[0].end).toBe(1);
      expect(pedals[1].start).toBeGreaterThan(1.5);
    });

    it("lets go of a note when its own key or the one beside it is struck", () => {
      const written = song(
        [
          note(RIGHT, 60, 0, 0.5),
          note(RIGHT, 67, 0.25, 0.25),
          note(RIGHT, 61, 0.75, 0.25),
          note(RIGHT, 67, 0.75, 0.25),
          note(RIGHT, 84, 1, 0.5),
          note(RIGHT, 85, 1.75, 0.25),
        ],
        movie,
      );
      const { notes } = play(written);
      const [c, g, cSharp, gAgain, high] = notes;
      expect(c.soundEnd).toBeCloseTo(cSharp.start);
      expect(g.soundEnd).toBeCloseTo(gAgain.start);
      // High strings die away too soon to blur.
      expect(high.soundEnd).toBeGreaterThan(notes[5].start);
    });

    it("changes within a bar where the harmony would blur", () => {
      const written = song(
        [
          note(LEFT, 48, 0, 1),
          note(LEFT, 52, 1, 1),
          note(LEFT, 53, 2, 1),
          note(LEFT, 57, 3, 1),
        ],
        movie,
      );
      const { pedals } = play(written);
      expect(pedals).toHaveLength(2);
      expect(pedals[1].start).toBeGreaterThan(1);
      expect(pedals[1].start).toBeLessThan(1.2);
    });
  });

  it("follows a lead-in, a meter change and a tempo change", () => {
    const change = 480 * 13;
    const tempos = [
      { tick: 0, microseconds: 500000 },
      { tick: change, microseconds: 400000 },
    ];
    const clock = createBeatClock(480, tempos);
    const notes = Array.from({ length: 22 }, (_, beat) =>
      note(LEFT, 40 + (beat % 3) * 7, 0, 1, {
        start: clock.time(beat),
        end: clock.time(beat + 1),
        soundEnd: clock.time(beat + 1),
      }),
    );
    const written = song(notes, {
      ...movie,
      tempos,
      leadInBeats: 1,
      timeSignatures: [
        { tick: 0, numerator: 3, denominator: 4 },
        { tick: change, numerator: 4, denominator: 4 },
      ],
    });
    const { pedals } = play(written);
    const beats = pedals.map((press) =>
      Math.floor(clock.at(press.start - 0.02)),
    );
    // The lead-in, four bars of three beats, then bars of four.
    expect(beats).toEqual([0, 1, 4, 7, 10, 13, 17, 21]);
  });

  it("copes with a song that has no notes to play", () => {
    const written = song([note(RIGHT, 60, 0, 1)], { ...movie, notes: [] });
    expect(play(written)).toMatchObject({ notes: [], pedals: [] });
  });
});
