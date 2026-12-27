import { describe, expect, it } from "vitest";
import {
  BLACK_KEY_HEIGHT,
  KEYBOARD_HEIGHT,
  keyLayout,
  pianoKeyAt,
  range,
} from "../src/render";
import type { Song } from "../src/song";

const song: Song = {
  id: "keyboard-geometry",
  title: "Keyboard geometry",
  duration: 1,
  ppq: 480,
  tempos: [],
  warnings: [],
  tracks: [],
  notes: [],
};
const keys = keyLayout(...range(song));

describe("piano keyboard geometry and pointer input", () => {
  it("keeps narrower black keys centered on their white-key boundaries", () => {
    for (const key of keys.filter((candidate) => candidate.black)) {
      const precedingWhite = keys.find(
        (candidate) => candidate.pitch === key.pitch - 1,
      )!;
      expect(key.width / precedingWhite.width).toBeCloseTo(0.56);
      expect(key.x + key.width / 2).toBeCloseTo(
        precedingWhite.x + precedingWhite.width,
      );
    }
  });

  it.each([400, 700])(
    "prioritizes black keys only within their visible height on a %ipx canvas",
    (height) => {
      const top = height - KEYBOARD_HEIGHT;
      for (const key of keys.filter((candidate) => candidate.black)) {
        // Use the right half so the white key below is unambiguous at the boundary.
        const x = key.x + key.width * 0.75;
        expect(pianoKeyAt(song, x, top, height)).toBe(key.pitch);
        expect(pianoKeyAt(song, x, top + BLACK_KEY_HEIGHT - 0.01, height)).toBe(
          key.pitch,
        );
        expect(pianoKeyAt(song, x, top + BLACK_KEY_HEIGHT, height)).toBe(
          key.pitch + 1,
        );
        expect(pianoKeyAt(song, x, height - 1, height)).toBe(key.pitch + 1);
      }
    },
  );

  it("preserves the full front surface of every white key as a click target", () => {
    const height = 400;
    for (const key of keys.filter((candidate) => !candidate.black)) {
      for (const fraction of [0.05, 0.5, 0.95]) {
        expect(
          pianoKeyAt(song, key.x + key.width * fraction, height - 1, height),
        ).toBe(key.pitch);
      }
    }
  });

  it("does not play notes for clicks on the waterfall or outside the keyboard", () => {
    const height = 400;
    expect(
      pianoKeyAt(song, 0.5, height - KEYBOARD_HEIGHT - 0.01, height),
    ).toBeUndefined();
    expect(pianoKeyAt(song, 0.5, height + 0.01, height)).toBeUndefined();
    expect(pianoKeyAt(song, -0.01, height - 1, height)).toBeUndefined();
    expect(pianoKeyAt(song, 1.01, height - 1, height)).toBeUndefined();
  });
});

describe("keyboard with the teacher duet", () => {
  it("keeps the keys on the student's part, however low the duet goes", () => {
    const duetSong: Song = {
      ...song,
      notes: [
        {
          id: "melody",
          pitch: 79,
          start: 0,
          end: 1,
          soundEnd: 1,
          velocity: 0.5,
          track: 1,
          channel: 1,
        },
      ],
      duet: {
        octaves: 1,
        notes: [
          {
            id: "bass",
            pitch: 31,
            start: 0,
            end: 1,
            soundEnd: 1,
            velocity: 0.5,
            track: 2,
            channel: 2,
          },
        ],
      },
    };
    expect(range(duetSong)).toEqual([48, 84]);
    const height = 400;
    // The leftmost white key is C3, not the duet's G1.
    expect(pianoKeyAt(duetSong, 0.001, height - 1, height)).toBe(48);
  });
});

describe("workbook keyboard hit testing", () => {
  it("distinguishes the raised keys, controls, answers, and the two gaps", async () => {
    const { workbookKeyAt, workbookKeys } =
      await import("../src/workbookKeyboard");
    for (const k of workbookKeys()) {
      const hit = workbookKeyAt(k.x + k.width / 2, k.black ? 40 : 130, 148);
      if (k.black && k.zone !== "play") expect(hit).toBeUndefined();
      else expect(hit?.pitch).toBe(k.pitch);
    }
    for (const unit of [4.5, 20.5])
      expect(workbookKeyAt(unit / 25, 100, 148)).toBeUndefined();
    expect(workbookKeyAt(0.5, 1, 148)).toBeUndefined();
    expect(workbookKeyAt(0.5, 150, 148)).toBeUndefined();
  });
});
