import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSong, songVersion, type Song } from "../src/song";
import { withPassacagliaFingering } from "../src/passacaglia";
import { demonstration, prepare } from "../src/hands/plan";
import { openLibrary, validateSong } from "../src/library";
import { createBeatClock } from "../src/timeline";

function transcription() {
  const folder = mkdtempSync(join(tmpdir(), "passacaglia-"));
  try {
    const file = join(folder, "excerpt.mid");
    execFileSync(process.execPath, ["scripts/create-passacaglia.mjs", file]);
    return parseSong(
      new Uint8Array(readFileSync(file)),
      "Passacaglia (opening excerpt)",
      "passacaglia-excerpt-v1",
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function libraryCopy(): Song {
  const song = transcription();
  // The library manifest assigns the two MIDI tracks before publication.
  for (const track of song.tracks) {
    if (track.name === "Left hand") track.hand = "left";
    if (track.name === "Right hand") track.hand = "right";
  }
  return { ...song, library: { book: "classical" } };
}

describe("Passacaglia score transcription", () => {
  it("imports 22 complete bars with separate hands, cadences and the printed 8va", () => {
    const song = transcription();
    validateSong(song, song.id);
    expect(song.warnings).toEqual([]);
    expect(song.timeSignatures).toEqual([
      { tick: 0, numerator: 4, denominator: 4 },
    ]);
    const clock = createBeatClock(song.ppq, song.tempos);
    const right = song.notes.filter(
      (note) =>
        song.tracks.find((track) => track.id === note.track)?.name ===
        "Right hand",
    );
    const left = song.notes.filter(
      (note) =>
        song.tracks.find((track) => track.id === note.track)?.name ===
        "Left hand",
    );
    expect(right).toHaveLength(140);
    expect(left).toHaveLength(176);
    expect(right.slice(0, 8).map((note) => note.pitch)).toEqual([
      72, 84, 83, 84, 81, 84, 79, 84,
    ]);
    expect(left.slice(0, 8).map((note) => note.pitch)).toEqual([
      45, 57, 64, 60, 69, 60, 64, 60,
    ]);
    expect(clock.at(right[0].start)).toBeCloseTo(8);
    const atBar = (bar: number) =>
      right.filter((note) => {
        const beat = clock.at(note.start);
        return beat >= (bar - 1) * 4 - 1e-6 && beat < bar * 4 - 1e-6;
      });
    expect(atBar(9).map((note) => note.pitch)).toEqual([81, 80, 78, 80, 81]);
    expect(
      atBar(9).map(
        (note) =>
          Math.round((clock.at(note.end) - clock.at(note.start)) * 1e6) / 1e6,
      ),
    ).toEqual([1, 0.5, 0.5, 1.5, 0.5]);
    expect(atBar(19).map((note) => note.pitch)).toEqual([
      84, 96, 95, 96, 93, 96, 91, 96,
    ]);
    expect(
      clock.at(Math.max(...song.notes.map((note) => note.end))),
    ).toBeCloseTo(88);
  });

  it("adds a playable guide for all 316 attacks without changing the original or its saved progress key", async () => {
    const original = libraryCopy();
    const entry = {
      id: original.id,
      title: original.title,
      collection: "classical" as const,
      song: "songs/" + original.id + ".json",
    };
    const index = {
      version: 1,
      songs: [
        {
          id: "exercise",
          title: "Exercise",
          song: "songs/exercise.json",
          collection: "classes",
        },
        entry,
      ],
    };
    const lib = await openLibrary(
      (path) => path,
      async (path) => Response.json(path === "index.json" ? index : original),
    );
    const piece = await lib.load(entry);
    expect(piece.library?.suggestedPositions?.left).toContain("A2");
    expect(piece.library?.suggestedPositions?.right).toContain("C5");
    expect(songVersion(piece)).toBe(songVersion(original));
    expect(
      piece.notes.map(
        ({ finger: _finger, fingerHand: _hand, ...note }) => note,
      ),
    ).toEqual(original.notes);
    const plan = prepare(piece);
    expect(plan.gaps).toEqual([]);
    expect(plan.notes).toHaveLength(316);
    expect(plan.plans.map((p) => p.frames.length)).toEqual([176, 140]);
    for (const attack of plan.notes) {
      const hand = demonstration(plan, attack.t, true, new Set())[attack.s]!;
      const pad = hand.fingers[attack.index];
      expect(pad.hit).toBe(1);
      expect(pad.tip[0]).toBeCloseTo(attack.key.cx);
      expect(pad.tip[2] - pad.radius).toBeCloseTo(
        (attack.key.black ? 0.39 : 0) - 0.115,
      );
    }
    const left = piece.notes.filter((n) => n.fingerHand === "left");
    const right = piece.notes.filter((n) => n.fingerHand === "right");
    expect(left.slice(0, 8).map((n) => n.finger)).toEqual([
      5, 2, 1, 4, 1, 4, 2, 4,
    ]);
    expect(right.slice(0, 8).map((n) => n.finger)).toEqual([
      1, 5, 4, 5, 3, 5, 2, 5,
    ]);
    expect(right.slice(-32).map((n) => n.finger)).toEqual(
      right.slice(0, 32).map((n) => n.finger),
    );
  });

  it("only annotates the matching arrangement and preserves existing assignments", () => {
    const song = libraryCopy();
    const copy = structuredClone(song);
    const piece = withPassacagliaFingering(song);
    expect(song).toEqual(copy);
    expect(withPassacagliaFingering(piece)).toBe(piece);
    const other = { ...song, id: "other" };
    expect(withPassacagliaFingering(other)).toBe(other);
    const alternate = libraryCopy();
    alternate.notes[0].pitch++;
    expect(withPassacagliaFingering(alternate)).toBe(alternate);
    const published = libraryCopy();
    published.notes[0].finger = 4;
    expect(withPassacagliaFingering(published)).toBe(published);
    const reordered = withPassacagliaFingering({
      ...song,
      notes: [...song.notes].reverse(),
    });
    expect([...reordered.notes].reverse()).toEqual(piece.notes);
  });
});
