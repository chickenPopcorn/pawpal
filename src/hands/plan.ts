import { keyLayout, range } from "../render";
import { suggestedFinger, type Song, type Note } from "../song";
import { chords } from "../engine";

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
const depth = [0.92, 1.55, 1.8, 1.58, 1.3];
const limits = [
  [-4.4, -0.25],
  [-2.6, 0.25],
  [-1.6, 1.6],
  [-0.25, 2.7],
  [0.33, 4.2],
];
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
}
type HandPlan = {
  sign: number;
  frames: Group[];
  seat: number;
  keys: Key[];
  notes: Strike[];
};
export function keyDepth(n: Strike, t: number) {
  return ramp(n.t - 0.042, n.t, t) * (1 - ramp(n.up, n.up + 0.068, t));
}

// Compute the intersection of allowable palm positions in thumb-to-pinky coordinates.
function bounds(targets: Group["targets"], sign: number) {
  let lo = -Infinity,
    hi = Infinity,
    prev = -Infinity;
  for (const [i, n] of targets.entries())
    if (n) {
      const x = n.key.cx * sign;
      if (x <= prev) return null;
      prev = x;
      lo = Math.max(lo, x - limits[i][1]);
      hi = Math.min(hi, x - limits[i][0]);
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
    const center =
      active.reduce((a, n) => a + n.key.cx * sign - neutral[n.index], 0) /
      active.length;
    const roll =
      active.reduce((a, n) => a + (n.index - 2) * 0.069, 0) / active.length;
    const forward = Math.max(
      ...active.map((n) =>
        n.key.black ? [1, 0.47, 0.36, 0.54, 0.78][n.index] : 0,
      ),
    );
    frames.push({
      time,
      targets,
      ...span,
      center,
      roll,
      pitch: 0.033 * active.length,
      forward,
      tips: [],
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
    for (let k = i; k < j; k++) frames[k].center = chosen;
    i = j;
  }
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
        const lower = l < 0 ? limits[i][0] : x[l] + 0.78 * (i - l);
        const upper = r >= 5 ? limits[i][1] : x[r] - 0.78 * (r - i);
        const pad =
          l < 0
            ? Math.min(upper, neutral[i] * 0.9)
            : r > 4
              ? Math.max(lower, neutral[i] * 0.9)
              : mix(x[l], x[r], (i - l) / (r - l));
        x[i] = clamp(
          lower <= upper ? clamp(neutral[i] * 0.9, lower, upper) : pad,
          limits[i][0],
          limits[i][1],
        );
      }
    f.tips = f.targets.map((n, i) => {
      const spread = Math.abs(x[i] - neutral[i]);
      const y = n?.key.black
        ? 2.24 + (i === 2 ? 0.23 : i === 0 ? 0 : 0.11)
        : Math.max(0.52, depth[i] - 0.17 * spread);
      return [
        x[i] * sign,
        y + (n ? 0 : 0.06 + f.forward * 0.28),
        radius[i] + (n?.key.black ? 0.39 : 0) + (n ? 0 : 0.46),
      ];
    });
    f.center *= sign;
  }
  return { sign, frames, seat, keys, notes };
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
  return { width, keys, notes, gaps };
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

export function pose(plan: HandPlan, t: number) {
  const { frames, sign, seat } = plan;
  if (!frames.length) return;
  let l = 0,
    r = frames.length;
  while (l < r) {
    const m = (l + r) >> 1;
    if (frames[m].time <= t) l = m + 1;
    else r = m;
  }
  const a = frames[Math.max(0, l - 1)],
    b = frames[Math.min(frames.length - 1, l)];
  const gap = b.time - a.time;
  const air = Math.abs(b.center - a.center);
  const travel = Math.min(gap * (air > 4 ? 0.94 : 0.82), 0.28 + 0.046 * air);
  const u = a === b ? 0 : ramp(b.time - travel, b.time, t);
  const x = mix(a.center, b.center, u);
  const lift = 4 * u * (1 - u);
  // The elbow stays aimed at a stable point on the player's side of the piano.
  const forearmOffset = clamp((seat - x) * 0.24, -2.4, 2.4);
  const angle = a === b ? 0 : ramp(b.time - Math.min(0.52, gap), b.time, t);
  const roll = mix(a.roll, b.roll, angle),
    pitch = mix(a.pitch, b.pitch, angle);
  const forward = mix(a.forward, b.forward, u);
  const leap = lift * Math.min(0.56, air * 0.095);
  const fingers = a.tips.map((p, i) => {
    const q = b.tips[i],
      n = a.targets[i],
      next = b.targets[i];
    const keep = a !== b && n && n === next && n.t <= t;
    const delta = Math.abs(p[0] - q[0]) + air;
    const wait = air > 0 ? travel : Math.min(gap * 0.66, 0.23 + delta * 0.046);
    const release = n ? Math.min(n.liftAt, b.time - wait) : a.time;
    const start = Math.max(a.time, release);
    const v =
      a === b
        ? 0
        : ramp(Math.max(start, b.time - Math.max(wait, travel)), b.time, t);
    const blend = air > 0 ? u : v;
    const follow = mix(
      a.targets[i - 1] || a.targets[i + 1] ? 0.055 : 0,
      b.targets[i - 1] || b.targets[i + 1] ? 0.055 : 0,
      angle,
    );
    const rest = 0.435 + 0.018 * i - follow;

    const heldAfter =
      n && t > n.liftAt ? ramp(n.liftAt, n.liftAt + 0.14, t) : 0;
    const contact = n
      ? 1 -
        ramp(start, Math.min(b.time, start + Math.min(0.14, wait * 0.45)), t)
      : 0;
    const rising =
      a === b ? 0 : ramp(b.time - Math.min(0.2, wait * 0.43), b.time, t);
    const hit = keep
      ? 1
      : Math.max(
          n
            ? a === b
              ? t < n.t
                ? ramp(n.t - 0.3, n.t, t)
                : 1 - heldAfter
              : contact
            : 0,
          next ? rising : 0,
        );
    const relX = mix(p[0], q[0], blend);
    let y = mix(p[1], q[1], blend);
    const height = mix(
      n?.key.black ? 0.39 : 0,
      next?.key.black ? 0.39 : 0,
      blend,
    );
    const arc = 4 * blend * (1 - blend);
    const fall =
      Math.max(n ? keyDepth(n, t) : 0, next ? keyDepth(next, t) : 0) * 0.115;
    let z =
      radius[i] + height + (1 - hit) * (rest + arc * 0.17 + leap) - fall * hit;
    if (keep) {
      y = p[1];
      z = p[2] - fall;
    }
    // Clear a black key before sweeping laterally past it.
    const crossingBlack = n?.key.black || next?.key.black;
    if (crossingBlack && !keep) {
      z += 0.16 * arc * (1 - hit);
    }
    // Relax free fingers toward the palm, and clear raised keys in transit.
    const free = 1 - hit;
    const tx = x + relX;
    y -= free * (0.18 + 0.06 * follow);
    if (y > 1.82 && Math.abs(tx - Math.round(tx)) > 0.0005) {
      const clearance =
        ramp(0.0, 0.24, Math.abs(tx - Math.round(tx))) * ramp(1.82, 2.18, y);
      z = Math.max(z, radius[i] + 0.39 * clearance);
    }
    return { tip: [tx, y, z], hit, radius: radius[i], flex: free * 0.215 };
  });
  // Never move a fingertip off its key to separate two passing fingers.
  separate(fingers);
  return { x, sign, forearmOffset, fingers, roll, pitch, forward, leap };
}

type Pad = { tip: number[]; hit: number; radius: number };
function separate(pads: Pad[]) {
  for (const [i, a] of pads.entries())
    for (let j = 0; j < i; j++) {
      const b = pads[j];
      const dx = b.tip[0] - a.tip[0],
        dy = b.tip[1] - a.tip[1],
        dz = b.tip[2] - a.tip[2];
      const limit = a.radius + b.radius + 0.035;
      if (dx * dx + dy * dy + dz * dz >= limit * limit) continue;
      const free = a.hit < b.hit ? a : b,
        other = free === a ? b : a;
      if (free.hit >= 0.99999) continue;
      free.tip[2] = Math.max(
        free.tip[2],
        other.tip[2] + Math.sqrt(limit * limit - dx * dx - dy * dy),
      );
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
