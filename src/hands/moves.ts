import { createMeterMap } from "../notation";
import { createBeatClock } from "../timeline";
import type { Song } from "../song";
import { prepare } from "./plan";

export type FastMove = {
  hand: "left" | "right";
  bar: number;
  time: number;
  start: number;
  end: number;
};

// Threshold used by the two-song study, in white-key widths per second.
const FAST_SHIFT = 25;
export function fastMoves(song: Song): FastMove[] {
  const clock = createBeatClock(song.ppq, song.tempos),
    meter = createMeterMap(song);
  const list: FastMove[] = [];
  let plans: ReturnType<typeof prepare>["plans"];
  try {
    plans = prepare(song).plans;
  } catch {
    return [];
  }
  for (const [s, plan] of plans.entries()) {
    for (let i = 1; i < plan.frames.length; i++) {
      const previous = plan.frames[i - 1],
        current = plan.frames[i];
      if (
        Math.abs(current.center - previous.center) <=
        FAST_SHIFT * (current.time - previous.time)
      )
        continue;
      const time = current.time;
      list.push({
        hand: s ? "right" : "left",
        bar: meter.at(Math.max(0, clock.at(time) - meter.leadIn)).measure + 1,
        time,
        start: Math.max(0, previous.time - 0.8),
        end: Math.min(song.duration, time + 1.1),
      });
    }
  }
  return list.sort((a, b) => a.time - b.time);
}
