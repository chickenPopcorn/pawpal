import type { Mode, Practice } from "../engine";
import { firstIndexAtOrAfter, lastIndexAtOrBefore } from "../timeline";
import type { Assignments } from "./plan";

interface PreviewFrame {
  time: number;
  mode: Mode;
  speed: number;
  playing: boolean;
  down: ReadonlySet<number>;
  reducedMotion: boolean;
}

// Cue one attack across both hands, using the same passage and chord
// boundaries as scoring. Never skip ahead just because fingering is missing.
export function nextFingers(
  source: Assignments,
  practice: Practice,
  { time, mode, speed, playing, down, reducedMotion }: PreviewFrame,
) {
  const { groups, hit } = practice;
  let group = practice.gate;
  if (mode !== "wait") {
    // A paused seek previews the attack at the cursor. Once it sounds,
    // point to the following attack, even if the first note is sustaining.
    let index = playing
      ? lastIndexAtOrBefore(groups, "start", time) + 1
      : firstIndexAtOrAfter(groups, "start", time - 0.001);
    if (mode === "rhythm") {
      while (groups[index]?.notes.every((n) => hit.has(n.id))) index++;
    }
    group = groups[index];
  }
  if (!group) return;
  // Half a second of real time, independent of playback speed.
  const remaining = (group.start - time) / speed;
  if (remaining >= 0.5) return;
  const intensity = reducedMotion ? 1 : Math.min(1, (0.5 - remaining) / 0.12);
  const fingers = Array<number>(10).fill(0);
  for (const note of group.notes) {
    // Wait requires all pitches down together. Releasing one early must
    // bring its light back, and a held key cannot count for a repeated note.
    if (hit.has(note.id) && (mode !== "wait" || down.has(note.pitch))) continue;
    const strike = source.byId.get(note.id);
    if (strike) fingers[strike.s * 5 + strike.index] = intensity;
  }
  return fingers;
}
