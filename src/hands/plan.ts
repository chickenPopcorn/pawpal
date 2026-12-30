import { keyLayout, range } from "../render";
import { suggestedFinger, type Song, type Note } from "../song";
import { chords } from "../engine";
import { knuckleY, knuckleZ, lengths, roots } from "./anatomy";

// Keep the original compact movie layout independent of hand availability.
export function hasCombined(song: Song) {
  return (
    song.library?.book === "movies" &&
    ["bearpaws-river-flows-in-you-v1", "bearpaws-summer-v1"].includes(song.id)
  );
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export function ramp(a: number, b: number, t: number) {
  const u = clamp((t - a) / Math.max(0.000001, b - a));
  return u * u * u * (10 + u * (-15 + 6 * u));
}
const neutral = [-2.28, -1.05, 0, 1.02, 2.01];
const radius = [0.364, 0.33, 0.34, 0.312, 0.285];
const depth = [0.56, 1.55, 1.8, 1.58, 1.3];
// How far a key may lie from the middle of the palm. A hand stays within the
// first range by moving, and opens up to the second only for a wide chord.
const relaxed = [
  [-3.1, -0.25],
  [-1.9, 0.25],
  [-1.1, 1.1],
  [-0.25, 1.9],
  [0.33, 2.9],
];
const limits = [
  [-4.4, -0.25],
  [-2.6, 0.25],
  [-1.6, 1.6],
  [-0.25, 2.7],
  [0.33, 4.2],
];
// How far each digit comes over the keys from its root while still a little bent.
const span = lengths.map((bones, i) =>
  Math.sqrt(
    (0.94 * bones.reduce((a, b) => a + b)) ** 2 -
      (knuckleZ + roots[i][2] - radius[i]) ** 2,
  ),
);
/** How far the palm goes in over the keys for finger `i` to reach a place. */
function inward(i: number, x: number, y: number) {
  const side = Math.min(Math.abs(x - roots[i][0]), 0.6 * span[i]);
  return Math.max(
    0,
    y - knuckleY - roots[i][1] - Math.sqrt(span[i] ** 2 - side ** 2),
  );
}
export type Key = { cx: number; black: boolean; pitch: number; w: number };
export type Strike = {
  key: Key;
  s: number;
  index: number;
  t: number;
  up: number;
  note: Note;
  liftAt: number;
};
interface Group {
  time: number;
  targets: (Strike | undefined)[];
  lo: number;
  hi: number;
  center: number;
  roll: number;
  pitch: number;
  forward: number;
  tips: number[][];
  /** Where the palm rests: the shared center, eased toward this chord. */
  palm: number;
  /** Which side of the hand strikes, from -2 (thumb) to 2 (little finger). */
  bias: number;
  /** How hard the attack lands on the wrist. */
  force: number;
  /** Slow rise and fall of the wrist through a phrase. */
  arch: number;
  /** When the hand sets off for this chord and when it gets there. */
  start: number;
  end: number;
  hop: number;
  /** 1 while the hand drifts through a fast run, 0 while it rests in place. */
  hurry: number;
  /** Small correction that keeps every key of this chord within reach. */
  fix: number;
}
/** One finger resting on one key, from touching it to letting go. */
type Contact = { n: Strike; on: number; off: number; x: number; y: number };
type HandPlan = {
  sign: number;
  frames: Group[];
  contacts: Contact[][];
  seat: number;
  keys: Key[];
  notes: Strike[];
};
// A finger lands this long before the note and carries the key down with it.
const press = 0.014;
export function keyDepth(n: Strike, t: number) {
  return clamp((t - n.t + press) / press) * (1 - ramp(n.up, n.up + 0.068, t));
}

// Compute the intersection of allowable palm positions in thumb-to-pinky coordinates.
function bounds(targets: Group["targets"], sign: number) {
  // Open the hand no further than these keys ask for.
  for (const open of [0, 0.25, 0.5, 0.75, 1]) {
    const span = opened(targets, sign, open);
    if (span) return span;
  }
  return null;
}
function opened(targets: Group["targets"], sign: number, open: number) {
  let lo = -Infinity,
    hi = Infinity,
    prev = -Infinity;
  for (const [i, n] of targets.entries())
    if (n) {
      const x = n.key.cx * sign;
      if (x <= prev) return null;
      prev = x;
      lo = Math.max(lo, x - mix(relaxed[i][1], limits[i][1], open));
      hi = Math.min(hi, x - mix(relaxed[i][0], limits[i][0], open));
    }
  return lo <= hi ? { lo, hi } : null;
}

function planHand(
  input: Strike[],
  sign: number,
  seat: number,
  keys: Key[],
  notes: Strike[],
): HandPlan {
  const frames: Group[] = [];
  for (let i = 0; i < input.length;) {
    const time = input[i].t;
    const targets: Group["targets"] = Array(5).fill(undefined);
    while (i < input.length && input[i].t - time < 0.00001) {
      const n = input[i++];
      if (targets[n.index]) throw Error("Two attacks for one finger");
      targets[n.index] = n;
    }
    // Keep prior contacts if the next chord can still be reached.
    for (const n of frames.at(-1)?.targets ?? [])
      if (n && n.liftAt > time + 0.001 && !targets[n.index]) {
        targets[n.index] = n;
        if (!bounds(targets, sign)) targets[n.index] = undefined;
      }
    const span = bounds(targets, sign);
    if (!span) throw Error("Unplayable chord");
    const active = targets.filter((n): n is Strike => !!n);
    const attacks = active.filter((n) => n.t === time);
    const center =
      active.reduce((a, n) => a + n.key.cx * sign - neutral[n.index], 0) /
      active.length;
    const roll =
      active.reduce((a, n) => a + (n.index - 2) * 0.069, 0) / active.length;
    frames.push({
      time,
      targets,
      ...span,
      center,
      roll,
      pitch: 0.033 * active.length,
      forward: 0,
      tips: [],
      palm: center,
      bias: mean(attacks.map((n) => n.index - 2)),
      force:
        mean(attacks.map((n) => loudness(n))) *
        (1 + 0.12 * (attacks.length - 1)),
      arch: 0,
      start: time,
      end: time,
      hop: 0,
      hurry: 0,
      fix: 0,
    });
  }
  // Lock a wrist for the longest consecutive run with a common reach.
  // When its range runs out, choose the next center from the lookahead.
  for (let i = 0; i < frames.length;) {
    let j = i,
      lo = -Infinity,
      hi = Infinity,
      sum = 0;
    while (j < frames.length) {
      const f = frames[j];
      if (Math.max(lo, f.lo) > Math.min(hi, f.hi)) break;
      lo = Math.max(lo, f.lo);
      hi = Math.min(hi, f.hi);
      sum += f.center;
      j++;
    }
    const chosen = clamp(sum / (j - i), lo, hi);
    for (let k = i; k < j; k++) {
      const f = frames[k];
      // Follow the melody a little, without leaving the shared reach.
      f.palm = clamp(mix(chosen, f.palm, 0.3), lo, hi);
      f.center = chosen;
    }
    i = j;
  }
  drift(frames, sign);
  const upcoming = Array.from({ length: 5 }, (_, i) =>
    input.filter((n) => n.index === i),
  );
  // Frames run forward in time, so each finger's place in its list does too.
  const turn = Array<number>(5).fill(0);
  for (const f of frames) {
    const x = f.targets.map((n, i) =>
      n ? n.key.cx * sign - f.center : neutral[i],
    );
    // Position the free fingers between pinned fingertips, with a relaxed curl.
    for (let i = 0; i < 5; i++)
      if (!f.targets[i]) {
        let l = i - 1,
          r = i + 1;
        while (l >= 0 && !f.targets[l]) l--;
        while (r < 5 && !f.targets[r]) r++;
        const lower = l < 0 ? relaxed[i][0] : x[l] + 0.95 * (i - l);
        const upper = r >= 5 ? relaxed[i][1] : x[r] - 0.95 * (r - i);
        const pad =
          l < 0
            ? Math.min(upper, neutral[i] * 0.9)
            : r > 4
              ? Math.max(lower, neutral[i] * 0.9)
              : mix(x[l], x[r], (i - l) / (r - l));
        x[i] = clamp(
          lower <= upper ? clamp(neutral[i] * 0.9, lower, upper) : pad,
          relaxed[i][0],
          relaxed[i][1],
        );
        // Shape the hand for the key this finger plays next.
        while (upcoming[i][turn[i]]?.t <= f.time) turn[i]++;
        const next: Strike | undefined = upcoming[i][turn[i]];
        const reach = next ? next.key.cx * sign - f.center : NaN;
        if (next && reach > relaxed[i][0] && reach < relaxed[i][1]) {
          const ready = 0.4 * (1 - ramp(0.25, 0.75, next.t - f.time));
          x[i] = mix(
            x[i],
            lower <= upper ? clamp(reach, lower, upper) : x[i],
            ready,
          );
        }
      }
    // Fingers first. With the hand further in, a thumb plays further in too.
    const places = Array<number>(5).fill(0);
    for (const i of [1, 2, 3, 4, 0]) {
      const n = f.targets[i];
      places[i] = n?.key.black
        ? 2.24 + (i === 2 ? 0.23 : i === 0 ? 0 : 0.11)
        : Math.max(0.52, depth[i] - 0.17 * Math.abs(x[i] - neutral[i])) +
          (i ? 0 : Math.min(0.9, f.forward * 0.8));
      if (n) f.forward = Math.max(f.forward, inward(i, x[i], places[i]));
    }
    f.tips = f.targets.map((n, i) => [
      x[i] * sign,
      // Idle fingers come forward with the palm, or they would fold up.
      places[i] + (n ? 0 : 0.06 + f.forward * (i ? 0.5 : 0.2)),
      radius[i] + (n?.key.black ? 0.39 : 0) + (n ? 0 : 0.46),
    ]);
    f.center *= sign;
    f.palm *= sign;
  }
  phrase(frames);
  frames.forEach((b, k) => {
    if (k) travel(frames[k - 1], b);
  });
  const plan = {
    sign,
    frames,
    contacts: touch(frames, sign),
    seat,
    keys,
    notes,
  };
  // Smoothing the path can leave the palm short of a chord. Measure that
  // once, so the hand is drawn there gradually instead of being pulled.
  const errors = frames.map((f) => {
    const at = lean(plan, f.time);
    return clamp(at * sign, f.lo, f.hi) * sign - at;
  });
  frames.forEach((f, k) => (f.fix = errors[k]));
  // While the hand drifts on, a finger lets go when its key is out of reach.
  if (frames.some((f) => f.hurry))
    plan.contacts.forEach((list, i) => {
      for (const c of list)
        for (let t = c.on + 0.05; t < c.off; t += 0.01) {
          const side = (c.x - lean(plan, t)) * sign;
          if (side < limits[i][0] - 0.1 || side > limits[i][1] + 0.1) c.off = t;
        }
    });
  return plan;
}

/**
 * In a fast run the hand has no time to stop at each position. Let it drift
 * along the straightest line that still reaches every key.
 */
function drift(frames: Group[], sign: number) {
  const pace = (a?: Group, b?: Group) => {
    if (!a || !b) return 0;
    const gap = b.time - a.time;
    return (
      ramp(10, 24, Math.abs(b.palm - a.palm) / gap) * (1 - ramp(0.3, 0.45, gap))
    );
  };
  const quick = frames.map((f, k) =>
      Math.max(pace(frames[k - 1], f), pace(f, frames[k + 1])),
    ),
    // A run stays a run between its shifts.
    hurry = quick.map((_, k) =>
      Math.max(
        ...[-2, -1, 0, 1, 2].map((d) =>
          frames[k + d] && Math.abs(frames[k + d].time - frames[k].time) < 0.45
            ? quick[k + d]
            : 0,
        ),
      ),
    );
  if (!hurry.some((x) => x > 0)) return;
  // Opening the hand halfway saves some of the way. The finger before is only
  // just letting go, so stay near its key too.
  const wide = frames.map((f) => opened(f.targets, sign, 0.5) ?? f);
  const reach = wide.map((f, k) => {
    const last = wide[k - 1];
    if (!last || released(frames[k - 1]) < frames[k].time - 0.03) return f;
    const lo = Math.max(f.lo, last.lo - 0.3),
      hi = Math.min(f.hi, last.hi + 0.3);
    return lo <= hi ? { lo, hi } : f;
  });
  const line = frames.map((f) => f.palm);
  for (let pass = 0; pass < 60; pass++)
    for (let k = 0; k < frames.length; k++) {
      if (!hurry[k]) continue;
      const f = frames[k],
        { lo, hi } = reach[k],
        room = Math.min(0.25, (hi - lo) / 2);
      let sum = 0,
        weight = 0;
      for (const m of [k - 1, k + 1]) {
        if (!frames[m]) continue;
        const w = 1 / Math.max(0.03, Math.abs(frames[m].time - f.time));
        sum += line[m] * w;
        weight += w;
      }
      line[k] = clamp(
        mix(f.palm, sum / weight, hurry[k]),
        lo + room,
        hi - room,
      );
    }
  frames.forEach((f, k) => {
    if (!hurry[k]) return;
    f.hurry = hurry[k];
    ({ lo: f.lo, hi: f.hi } = wide[k]);
    f.palm = line[k];
    f.center = mix(f.center, line[k], hurry[k]);
  });
}

const mean = (values: number[]) =>
  values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
const loudness = (n: Strike) => clamp(n.note.velocity || 0.6, 0.1, 1);
const released = (f: Group) =>
  Math.max(...f.targets.map((n) => (n ? n.liftAt : f.time)));

/** Raise the wrist through the middle of a phrase and settle it at the ends. */
function phrase(frames: Group[]) {
  for (let i = 0; i < frames.length;) {
    let j = i + 1;
    while (
      j < frames.length &&
      frames[j].time - released(frames[j - 1]) < 0.4 &&
      frames[j].time - frames[i].time < 5
    )
      j++;
    const from = frames[i].time,
      length = Math.max(0.001, frames[j - 1].time - from);
    const height = 0.2 * Math.min(1, length / 1.5);
    for (let k = i; k < j; k++)
      frames[k].arch =
        height * Math.sin((Math.PI * (frames[k].time - from)) / length);
    i = j;
  }
}

/** Time the move into `b`. A long way or a rest leaves time to arrive early. */
function travel(a: Group, b: Group) {
  const gap = b.time - a.time,
    air = Math.abs(b.palm - a.palm),
    far = ramp(1.2, 4, air),
    rest = Math.max(0, b.time - Math.max(a.time, released(a)));
  const needed = mix(
    Math.min(gap, 0.42),
    Math.min(gap * 0.8, 0.22 + 0.036 * air),
    far,
  );
  const spare = Math.max(0, gap - needed);
  const early = Math.min(
    0.34,
    spare * 0.45,
    far * 0.12 + 0.3 * Math.max(0, rest - 0.15),
  );
  b.end = b.time - early;
  b.start = Math.max(
    a.time,
    b.end - needed - Math.min(0.35, Math.max(0, rest - needed) * 0.5),
  );
  b.hop = Math.max(Math.min(0.6, air * 0.1) * far, 0.4 * ramp(0.15, 1.1, rest));
}

/** Decide when each finger leaves its key, in time to reach the next one. */
function touch(frames: Group[], sign: number) {
  return Array.from({ length: 5 }, (_, i) => {
    const contacts: Contact[] = [];
    frames.forEach((f, k) => {
      const n = f.targets[i];
      if (!n || contacts.at(-1)?.n === n) return;
      let off = n.liftAt;
      // Look ahead only as far as it can matter. Searching the rest of the
      // song for every note would freeze the page on a long one.
      let later = k + 1;
      while (frames[later]?.targets[i] === n) later++;
      const soon = (until: number, test: (m: Strike, j: number) => boolean) => {
        for (let m = k + 1; frames[m]?.time < until; m++)
          if (frames[m].targets.some((x, j) => x && test(x, j)))
            return frames[m];
      };
      if (later < frames.length) {
        let after = later;
        while (after < frames.length && !frames[after].targets[i]) after++;
        const g = frames[later],
          next: Group | undefined = frames[after];
        // Let go once the palm has moved on by a third of a key, or when the
        // reach gives out.
        const away = Math.abs(g.palm - frames[later - 1].palm),
          side = (n.key.cx - g.palm) * sign,
          drifting =
            g.hurry > 0.5 && side > limits[i][0] && side < limits[i][1];
        if (away > 1.2 && !drifting)
          off = Math.min(off, mix(g.start, g.end, Math.cbrt(0.3 / away)));
        else if (n.liftAt > g.time) off = Math.min(off, g.time);
        if (next) {
          const key = next.targets[i]!.key,
            hop =
              Math.abs(key.cx - n.key.cx) + (key.black === n.key.black ? 0 : 2);
          off = Math.min(off, next.time - Math.min(0.24, 0.13 + hop * 0.035));
        }
        // Clear the key in time for another finger that repeats it.
        const taken = soon(
          Math.max(off + 0.1, n.t + 0.15),
          (m, j) => j !== i && m.key.pitch === n.key.pitch,
        );
        if (taken) off = Math.min(off, taken.time - 0.1);
        // Make way for a finger that has to cross over to the other side.
        const crossing =
          i &&
          soon(
            off + 0.2,
            (m, j) =>
              j > 0 && m.t > n.t && (m.key.cx - n.key.cx) * sign * (j - i) < 0,
          );
        if (crossing) off = Math.min(off, crossing.time - 0.2);
        const gap = Math.min((next ?? g).time, taken?.time ?? Infinity) - n.t;
        off = Math.max(off, n.t + Math.min(0.06, gap * 0.4));
      }
      contacts.push({ n, on: n.t, off, x: n.key.cx, y: f.tips[i][1] });
    });
    return contacts;
  });
}

export function instrument(song: Song) {
  const layout = keyLayout(...range(song)),
    width = 1 / layout[0].width;
  const keys = layout.map((k) => ({
    pitch: k.pitch,
    black: k.black,
    cx: Math.round((k.x + k.width / 2) * width * 2) / 2,
    w: k.width * width,
  }));
  return { width, keys };
}

type Gap = { side: number; start: number; end: number };
/** Keep unreliable assignments out of the animation, never out of playback. */
export function assignments(song: Song, selected = song.notes) {
  // Filter the attacks, never the keyboard. Even a skipped bass track
  // determines the left edge of the instrument and its touch coordinates.
  const { width, keys } = instrument(song);
  const map = new Map(keys.map((k) => [k.pitch, k]));
  const hands = new Map(song.tracks.map((t) => [t.id, t.hand]));
  const notes: Strike[] = [];
  const gaps: Gap[] = [];
  for (const group of chords(selected)) {
    for (const [side, hand] of (["left", "right"] as const).entries()) {
      const attacks = group.notes.filter((n) => hands.get(n.track) === hand);
      if (!attacks.length) continue;
      const targets: Group["targets"] = Array(5).fill(undefined);
      const valid = attacks.every((note) => {
        const finger = suggestedFinger(note, hand);
        const key = map.get(note.pitch);
        if (!finger || !key || targets[finger - 1]) return false;
        targets[finger - 1] = {
          key,
          index: finger - 1,
          s: side,
          t: group.start,
          up: note.end,
          note,
          liftAt: note.end,
        };
        return true;
      });
      if (!valid || !bounds(targets, side === 0 ? -1 : 1)) {
        let end = group.start;
        for (const n of attacks) end = Math.max(end, n.end);
        gaps.push({ side, start: group.start, end });
        continue;
      }
      for (const target of targets) if (target) notes.push(target);
    }
  }
  const byId = new Map(notes.map((n) => [n.note.id, n]));
  return { width, keys, notes, gaps, byId };
}
export type Assignments = ReturnType<typeof assignments>;

export function prepare(song: Song, source = assignments(song)) {
  const { width, keys, gaps } = source;
  // Planning mutates lift times. Never mutate the source notes or the audit.
  const notes = source.notes.map((n) => ({ ...n }));
  // The same key can pass directly from one thumb to the other.
  // Allow a visual lift without changing the stored release or audio.
  const last = new Map<number, Strike>();
  for (const n of notes) {
    const prev = last.get(n.key.pitch);
    if (prev && prev.s !== n.s)
      prev.liftAt = Math.min(prev.up, Math.max(prev.t + 0.035, n.t - 0.145));
    last.set(n.key.pitch, n);
  }
  const plans = [-1, 1].map((sign, s) =>
    planHand(
      notes.filter((n) => n.s === s),
      sign,
      width / 2 + sign * 7,
      keys,
      notes,
    ),
  );
  return { width, keys, notes, plans, gaps };
}

// The hand is drawn from pure functions of song time, so a seek always lands
// on the same pose. Instead of live springs, each part of the arm reads the
// same path at its own moment: the wrist a little ahead, the fingertips late.
type Path = {
  fix: number;
  palm: number;
  forward: number;
  bias: number;
  pitch: number;
  arch: number;
  leap: number;
  tips: number[][];
};
function path({ frames }: HandPlan, t: number): Path {
  let l = 0,
    r = frames.length;
  while (l < r) {
    const m = (l + r) >> 1;
    if (frames[m].time <= t) l = m + 1;
    else r = m;
  }
  const a = frames[Math.max(0, l - 1)],
    b = frames[Math.min(frames.length - 1, l)];
  const u = a === b ? 0 : ramp(b.start, b.end, t);
  return {
    fix: mix(a.fix, b.fix, ramp(Math.max(a.time, b.time - 0.5), b.time, t)),
    palm: mix(a.palm, b.palm, u),
    forward: mix(a.forward, b.forward, u),
    bias: mix(a.bias, b.bias, u),
    pitch: mix(a.pitch, b.pitch, u),
    arch: mix(a.arch, b.arch, u),
    leap: 4 * u * (1 - u) * b.hop,
    tips: a.tips.map((p, i) => [
      mix(p[0], b.tips[i][0], u),
      mix(p[1], b.tips[i][1], u),
    ]),
  };
}
const taps = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75].map((x) => ({
  x,
  weight: (1 + Math.cos(Math.PI * x)) / 8,
}));
/** Average the path around `t`, so one move flows into the next. */
function flow(plan: HandPlan, t: number, width: number): Path {
  const sum: Path = {
    fix: path(plan, t).fix,
    palm: 0,
    forward: 0,
    bias: 0,
    pitch: 0,
    arch: 0,
    leap: 0,
    tips: Array.from({ length: 5 }, () => [0, 0]),
  };
  for (const { x, weight } of taps) {
    const p = path(plan, t + x * width);
    sum.palm += p.palm * weight;
    sum.forward += p.forward * weight;
    sum.bias += p.bias * weight;
    sum.pitch += p.pitch * weight;
    sum.arch += p.arch * weight;
    sum.leap += p.leap * weight;
    p.tips.forEach((tip, i) => {
      sum.tips[i][0] += tip[0] * weight;
      sum.tips[i][1] += tip[1] * weight;
    });
  }
  return sum;
}
/** Put the palm behind the finger that plays. */
const lean = (
  plan: HandPlan,
  t: number,
  body = flow(plan, t, 0.1),
  ahead = flow(plan, t + 0.06, 0.12),
) => body.palm + body.fix + 0.1 * ahead.bias * plan.sign;
/** Follow a difference freely while it is small, but never beyond `most`. */
const tether = (x: number, most: number) => most * Math.tanh(x / most);
/** Leave a value alone inside its range and ease it to a stop outside. */
function within(x: number, lo: number, hi: number, give = 0.3) {
  if (x < lo) return lo - tether(lo - x, give);
  if (x > hi) return hi + tether(x - hi, give);
  return x;
}
/** A smooth push that starts at 0, peaks at `peak` seconds and dies away. */
function pulse(t: number, peak: number) {
  if (t <= 0) return 0;
  const u = t / peak;
  return u * u * Math.exp(2 - 2 * u);
}

/** The wrist gives under each strike, goes in with it and springs back up. */
function recoil({ frames }: HandPlan, t: number) {
  let down = 0;
  for (let k = frames.length - 1; k >= 0; k--) {
    const f = frames[k],
      since = t - f.time;
    if (since < -0.2) continue;
    if (since > 1.4) break;
    // Quick notes share one arm movement rather than shaking the wrist.
    const near = Math.min(
      f.time - (frames[k - 1]?.time ?? -9),
      (frames[k + 1]?.time ?? f.time + 9) - f.time,
    );
    const size = (0.08 + 0.3 * f.force) * clamp(near / 0.34, 0.25, 1);
    const ready = clamp((since + 0.2) / 0.2);
    down +=
      size *
      (pulse(since, 0.075) -
        0.34 * pulse(since, 0.27) -
        0.3 * Math.sin(Math.PI * ready) ** 2);
  }
  return down;
}

// Fingers share tendons: the nearer the finger, the more it is drawn along.
const bond = [1, 0.5, 0.22, 0.08, 0.03];
const rests = [0.24, 0.38, 0.42, 0.41, 0.47];

function between(contacts: Contact[], t: number) {
  let l = 0,
    r = contacts.length;
  while (l < r) {
    const m = (l + r) >> 1;
    if (contacts[m].on - press <= t) l = m + 1;
    else r = m;
  }
  return { last: contacts[l - 1], next: contacts[l] };
}
/** How far this finger is pulling its neighbors: up to prepare, down to play. */
function pull(contacts: Contact[], t: number) {
  const { last, next } = between(contacts, t);
  let up = 0;
  if (next) up += 0.3 * ramp(next.on - 0.3, next.on - 0.09, t);
  if (last) {
    const held = 1 - ramp(last.off, last.off + 0.16, t);
    up +=
      0.3 * (1 - ramp(last.on - press, last.on + 0.05, t)) -
      held * (0.1 + 0.26 * loudness(last.n)) * pulse(t - last.on + 0.02, 0.07) -
      held * 0.1 * ramp(last.on, last.on + 0.1, t);
  }
  return up;
}

export function pose(plan: HandPlan, t: number) {
  const { frames, contacts, sign, seat } = plan;
  if (!frames.length) return;
  const body = flow(plan, t, 0.1),
    ahead = flow(plan, t + 0.06, 0.12),
    behind = flow(plan, t - 0.045, 0.09),
    arm = flow(plan, t + 0.02, 0.24);
  const breath = Math.sin(t * 1.55 + sign),
    sway = Math.sin(t * 1.13 + 2 * sign);
  const down = recoil(plan, t);

  const x = lean(plan, t, body, ahead);

  const leap = body.leap;
  const wrist = {
    x: tether(ahead.palm - body.palm, 0.75) + 0.16 * ahead.bias * sign,
    y: 0.5 * down + 0.05 * sway - 0.12 * ahead.leap,
    z:
      ahead.leap -
      leap +
      arm.arch -
      down +
      0.04 * breath +
      0.02 * Math.sin(t * 2.7),
  };
  const elbow = tether(arm.palm - body.palm, 0.8);
  // The elbow stays aimed at a stable point on the player's side of the piano.
  const forearmOffset =
    clamp((seat - arm.palm) * 0.24, -2.4, 2.4) + elbow * 0.6;
  const trail = tether(behind.palm - body.palm, 0.6);
  const speed = Math.abs(trail);

  const places = contacts.map((list, i) => {
    const { last, next } = between(list, t);
    const from = last?.off ?? -Infinity,
      to = next ? next.on - press : Infinity,
      free = to - from,
      playing = !!last && t <= last.off;
    const leaving = last
      ? 1 - ramp(from, from + Math.min(0.22, free * 0.8), t)
      : 0;
    const arriving = next
      ? ramp(to - Math.min(0.32, free), to - Math.min(0.018, free * 0.1), t)
      : 0;
    // Relaxed: carried by the hand, a little late and curled in transit.
    // The thumb hangs beside the palm and hardly curls.
    const curl = i ? 1 : 0.25;
    let across =
        x + trail * (i ? 1 : 0.3) + behind.tips[i][0] * (1 - 0.05 * speed),
      y =
        behind.tips[i][1] -
        curl * (0.25 + 0.34 * speed + 0.2 * leap) +
        0.5 * wrist.y +
        0.03 * Math.sin(t * (0.9 + 0.13 * i) + i * 1.7);
    // Reach out of the last key and into the next one.
    // Never past its reach, or it would wait there and then race to catch up.
    // It opens wide only at the key itself. On the way the palm brings it.
    const firm = playing ? 1 : Math.max(leaving, arriving) ** 4;
    /** 1 on a key, rising over `time` seconds before it and falling after. */
    const grip = (time: number) =>
      playing
        ? 1
        : Math.max(
            last ? 1 - ramp(from, from + time, t) : 0,
            next ? ramp(to - time, to, t) : 0,
          );
    const near = (at: number) =>
      x +
      sign *
        within(
          (at - x) * sign,
          mix(relaxed[i][0], limits[i][0], firm) - 0.1,
          mix(relaxed[i][1], limits[i][1], firm) + 0.1,
        );
    if (last) {
      across = mix(across, near(last.x), leaving);
      y = mix(y, last.y, leaving);
    }
    if (next) {
      across = mix(across, near(next.x), arriving);
      y = mix(y, next.y, arriving);
      // A thumb passes under close to the palm.
      if (i === 0) y -= arriving * (1 - arriving) * Math.min(1, free);
    }
    return {
      last,
      next,
      from,
      to,
      free,
      playing,
      leaving,
      y: playing ? last.y : y,
      x: playing
        ? last.x * sign
        : near(across) * sign +
          // A key let go at full stretch is left gradually, not in one step.
          (last
            ? (last.x - near(last.x)) *
              sign *
              (1 - ramp(from, from + Math.min(0.12, free * 0.6), t))
            : 0),
      firm,
      open: grip(0.08),
      grip: grip(0.12),
      near: grip(0.3),
    };
  });
  // The palm follows the fingers on their keys. One that is only getting ready
  // must not drag it away from them. Between two chords, when no finger is on a
  // key, it stays with those that are near.
  const holds = places.map(({ grip, near }, i) =>
    mix(near, grip, Math.max(...places.map((p, j) => (j === i ? 0 : p.grip)))),
  );
  spread(places);

  const fingers = places.map((place, i) => {
    const { last, next, from, to, free, playing, leaving, y } = place;
    const tx = place.x * sign;
    if (playing) {
      const z = radius[i] + (last!.n.key.black ? 0.39 : 0);
      return {
        tip: [tx, y, z - 0.115 * keyDepth(last!.n, t)],
        hit: 1,
        hold: 1,
        open: 1,
        radius: radius[i],
      };
    }
    let drawn = 0;
    contacts.forEach((list, j) => {
      const apart = Math.abs(i - j);
      if (apart && list.length)
        drawn +=
          bond[apart] * (i && j ? 1 : 0.4) * pull(list, t - 0.018 * apart);
    });
    let height =
      Math.max(0.1, rests[i] + drawn - 0.3 * down) +
      0.02 * Math.sin(t * (1.2 + 0.17 * i) + 2.3 * i + sign);
    if (last) height *= ramp(from, from + Math.min(0.15, free * 0.5), t);
    height += leap * 1.05;
    let hit = last ? 1 - ramp(from, from + 0.12, t) : 0;
    if (next) {
      // Lift from the knuckle, then speed up all the way into the key.
      const loud = loudness(next.n),
        fall = Math.min(mix(0.1, 0.06, loud), free * 0.5),
        lift =
          (0.42 + 0.44 * loud) * (i ? 1 : 0.7) * clamp(free / 0.17, 0.3, 1),
        wait = Math.min(0.2, (free - fall) * 0.9),
        drop = clamp((t - to + fall) / fall);
      height = mix(height, lift, ramp(to - fall - wait, to - fall, t));
      height *= 1 - drop ** 2.2;
      hit = Math.max(hit, drop ** 8);
    }
    const depth = last ? keyDepth(last.n, t) * leaving : 0;
    const z = radius[i] + 0.39 * ramp(1.82, 2.18, y) + height - 0.115 * depth;
    return {
      tip: [tx, y, z],
      hit,
      hold: holds[i],
      open: place.open,
      radius: radius[i],
    };
  });
  separate(fingers);
  return {
    x,
    sign,
    forearmOffset,
    fingers,
    roll: 0.085 * ahead.bias + 0.012 * sway,
    pitch: body.pitch,
    forward: body.forward,
    leap,
    wrist,
  };
}

/** Keep neighboring fingers side by side. One holding a key never gives way. */
function spread(places: { x: number; firm: number; near: number }[]) {
  for (let pass = 0; pass < 3; pass++)
    for (let apart = 1; apart < 4; apart++)
      for (let i = 1; i + apart < 5; i++) {
        const a = places[i],
          b = places[i + apart];
        const tight = 0.7 * apart - (b.x - a.x),
          soft = 0.28;
        if (tight <= -soft) continue;
        const push = tight >= soft ? tight : (tight + soft) ** 2 / (4 * soft);
        const left = 1 - a.firm,
          right = 1 - b.firm,
          share = push / Math.max(left + right, 0.3);
        a.x -= share * left;
        b.x += share * right;
      }
  // An idle thumb makes room for the index finger. A thumb on its way to or
  // from a key may pass under.
  const [thumb, index] = places;
  thumb.x -= (1 - thumb.near) * Math.max(0, thumb.x - index.x + 0.85);
}

type Pad = { tip: number[]; hit: number; radius: number };
/**
 * Lift a free finger over one it passes. The push grows from nothing as they
 * approach, so neither jumps. Never move a pad that is holding a key.
 */
function separate(pads: Pad[]) {
  for (const [i, a] of pads.entries())
    for (let j = 0; j < i; j++) {
      const b = pads[j];
      const limit = a.radius + b.radius + 0.035;
      const gap = Math.hypot(b.tip[0] - a.tip[0], b.tip[1] - a.tip[1]) / limit;
      if (gap >= 1.5) continue;
      const need = limit * (1 - ramp(0.2, 1.35, gap)),
        near = 1 - ramp(1, 1.5, gap);
      // Fingers go over the thumb. Otherwise the one off its key gives way.
      const share = j === 0 ? 1 - a.hit : ramp(-0.5, 0.5, b.hit - a.hit);
      const over = share * (1 - a.hit),
        other = (1 - share) * (1 - b.hit);
      const up = near * Math.max(0, b.tip[2] + need - a.tip[2]),
        across = near * Math.max(0, a.tip[2] + need - b.tip[2]);
      a.tip[2] += up * over;
      b.tip[2] += across * other;
    }
}
export function pairedPose(plans: HandPlan[], t: number) {
  const result = plans.map((plan) => pose(plan, t));
  // Keep pads tangent to the key surface while passing raised keys.
  const active = new Map<Key, number>();
  for (const n of plans[0].notes) {
    if (n.t > t + 0.042) break;
    if (n.up + 0.068 >= t) active.set(n.key, keyDepth(n, t));
  }
  for (const h of result)
    if (h) {
      for (const pad of h.fingers) {
        const [x, y] = pad.tip;
        for (const key of plans[0].keys) {
          const dx = Math.max(
            0,
            Math.abs(x - key.cx) - key.w * 0.5 + (key.black ? 0.002 : 0.012),
          );
          if (dx >= pad.radius) continue;
          const dy = Math.max(0, (key.black ? 2.09 : 0.03) - y);
          const remaining = pad.radius ** 2 - dx * dx - dy * dy;
          if (remaining <= 0) continue;
          const surface =
            (key.black ? 0.39 : 0) - 0.115 * (active.get(key) ?? 0);
          pad.tip[2] = Math.max(pad.tip[2], surface + Math.sqrt(remaining));
        }
      }
      separate(h.fingers);
    }
  const left = result[0],
    right = result[1];
  if (left && right) separate([left.fingers[0], right.fingers[0]]);
  return result;
}

/** A suggestion in a practice mode must not look like a successful strike. */
export function demonstration(
  prepared: ReturnType<typeof prepare>,
  time: number,
  listen: boolean,
  down: ReadonlySet<number>,
) {
  const pair = pairedPose(prepared.plans, time);
  for (const gap of prepared.gaps) {
    if (gap.start > time) break;
    if (time < gap.end) pair[gap.side] = undefined;
  }
  if (!listen) {
    for (const hand of pair) {
      if (!hand) continue;
      for (const finger of hand.fingers) {
        const [x, y] = finger.tip;
        const pressed = prepared.keys.some(
          (key) =>
            down.has(key.pitch) &&
            Math.abs(key.cx - x) < 0.01 &&
            (key.black ? y > 2.09 : y <= 2.09),
        );
        if (pressed) continue;
        finger.hit = 0;
        finger.tip[2] = Math.max(
          finger.tip[2],
          finger.radius + (y > 1.82 ? 0.39 : 0) + 0.22,
        );
      }
    }
  }
  return pair;
}
