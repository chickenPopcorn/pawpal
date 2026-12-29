import { songVersion, type Finger, type Song } from "./song";

// Suggested fingering for our 22-bar transcription, not an attribution to
// the printed edition. Each row follows one hand's attacks in time order.
const bass: Finger[] = [5, 2, 1, 4, 1, 4, 2, 4];
const descending: Finger[][] = [
  [1, 5, 4, 5, 3, 5, 2, 5],
  [1, 5, 1, 5, 1, 5, 1, 5],
];
const ascending: Finger[][] = [
  [5, 1, 2, 1, 3, 1, 4, 1],
  [5, 1, 5, 1, 5, 1, 5, 1],
];
// Keep the longer fingers on the two black keys, then change fingers
// on the repeated note that begins the sustained bar.
const cadence: Finger[][] = [[4, 3, 2, 3, 4], [3]];
const fingers = {
  left: Array<Finger[]>(22).fill(bass).flat(),
  right: [
    // Rest in bars 1–2. Return to the same pattern one octave up in bar 19.
    ...descending,
    ...descending,
    ...descending,
    ...cadence,
    ...ascending,
    ...ascending,
    ...ascending,
    ...cadence,
    ...descending,
    ...descending,
  ].flat(),
};
const versions = { left: "47eed130", right: "747c031e" };

/** Apply only to the exact parts from scripts/create-passacaglia.mjs.
 * Leave the original file and any publisher-supplied fingering untouched. */
export function withPassacagliaFingering(song: Song): Song {
  if (
    song.id !== "passacaglia-excerpt-v1" ||
    song.library?.book !== "classical" ||
    song.notes.length !== fingers.left.length + fingers.right.length ||
    song.notes.some(
      (note) => note.finger !== undefined || note.fingerHand !== undefined,
    )
  )
    return song;
  const hands = new Map(song.tracks.map((t) => [t.id, t.hand]));
  const labels = new Map<
    string,
    { finger: Finger; fingerHand: "left" | "right" }
  >();
  for (const hand of ["left", "right"] as const) {
    const notes = song.notes
      .filter((note) => hands.get(note.track) === hand)
      .sort((a, b) => a.start - b.start);
    if (
      notes.length !== fingers[hand].length ||
      songVersion({ ...song, notes }) !== versions[hand]
    )
      return song;
    notes.forEach((note, i) =>
      labels.set(note.id, { fingerHand: hand, finger: fingers[hand][i] }),
    );
  }
  return {
    ...song,
    notes: song.notes.map((note) => ({ ...note, ...labels.get(note.id) })),
    library: {
      ...song.library,
      suggestedPositions: {
        left: "Start on A2 with 5. Release and move up to A3 with 2, then E4 with 1. Shift back for each new bass note.",
        right:
          "Rest for two bars. In bar 3, start on C5 with 1 and reach C6 with 5. Move an octave higher for bar 19.",
      },
    },
  };
}
