// A continuous iso-surface around articulated phalanges, thenar pad, palm and wrist.
// Only the local volume around each hand is sampled.
import {
  BufferGeometry,
  BufferAttribute,
  DynamicDrawUsage,
  Vector3,
} from "three";
import { edgeTable, triTable } from "three/addons/objects/MarchingCubes.js";
import {
  knuckleY,
  knuckleZ,
  lengths,
  palmLength,
  roots,
  splay,
} from "./anatomy";
export { lengths };
const v = (...args) => new Vector3(...args);
const Z = v(0, 0, 1);
// How much of its length a digit uses while it waits. A finger stays curled.
const waiting = [0.92, 0.8, 0.8, 0.8, 0.82];
// The last joint of a finger follows its middle joint: the two share a tendon.
// A thumb has no such link, and its tip stays nearly straight.
const follow = [0.25, 0.66, 0.66, 0.66, 0.66];
// How far the pad sits from the knuckle when the middle joint bends by `bend`.
function reach(f, bend) {
  const [a, b, c] = lengths[f],
    last = bend * (1 + follow[f]);
  const x = a + b * Math.cos(bend) + c * Math.cos(last),
    y = b * Math.sin(bend) + c * Math.sin(last);
  return { length: Math.hypot(x, y), rise: Math.atan2(y, x) };
}
const full = lengths.map((bones) => bones.reduce((a, b) => a + b));
const folded = lengths.map((_, f) => reach(f, 1.9).length);
/**
 * The nearest place to `line`, seen from the knuckle, that a digit can go. Only
 * one that plays (`use` near 1) opens and straightens all the way.
 */
function natural(line, f, sign, turn, use) {
  // Zero points along the hand, and positive away from the thumb.
  const angle = sign * (Math.atan2(line.x, line.y) + turn),
    open = 0.7 + 0.3 * use,
    side = Math.max(open * splay[f][0], Math.min(open * splay[f][1], angle)),
    flat = Math.hypot(line.x, line.y) * Math.max(0, Math.cos(angle - side)),
    toward = sign * side - turn;
  const place = v(flat * Math.sin(toward), flat * Math.cos(toward), line.z);
  const most = waiting[f] + (0.99 - waiting[f]) * use;
  return place.clampLength(folded[f], most * full[f]);
}
// Find the one natural bend that puts the pad on the requested contact point.
function joints(root, tip, f, sign) {
  const [a, b] = lengths[f];
  const axis = tip.clone().sub(root),
    d = axis.length();
  axis.normalize();
  const up = f === 0 ? v(-sign * 0.37, 0.13, 0.96) : Z.clone();
  up.addScaledVector(axis, -up.dot(axis)).normalize();
  let low = 0,
    high = 1.95;
  for (let i = 0; i < 28; i++) {
    const mid = (low + high) / 2;
    if (reach(f, mid).length > d) low = mid;
    else high = mid;
  }
  const bend = (low + high) / 2,
    { rise } = reach(f, bend);
  const along = (from, length, angle) =>
    from
      .clone()
      .addScaledVector(axis, length * Math.cos(angle))
      .addScaledVector(up, length * Math.sin(angle));
  const j1 = along(root, a, rise),
    j2 = along(j1, b, rise - bend);
  return [root, j1, j2, tip];
}
const wristY = knuckleY - palmLength;
// Roughly from the middle knuckle to the outer pads: weighs turning the hand
// against moving it.
const arm = 4;
export function rig(hand) {
  const { sign, roll, pitch, forward, leap, forearmOffset } = hand;
  const sway = hand.wrist ?? { x: 0, y: 0, z: 0 };
  // Articulate the palm from the wrist, with the arm pointing back to the seat.
  const joint = v(
    0.2 * sign + forearmOffset * 0.5,
    wristY + forward,
    1.29 + leap,
  );
  const wrist = joint.clone().add(v(sway.x, sway.y, sway.z));
  // The elbow is heavy: it takes up only part of what the wrist does.
  const forearm = v(
    0.15 * sign + forearmOffset + sway.x * 0.3,
    wristY - 2.47 + forward * 0.6 + sway.y * 0.5,
    1.11 + leap * 0.5 + sway.z * 0.35,
  );
  // The hand continues the line of the arm, so it points from the wrist to its
  // keys. It also turns so the knuckles stay behind when the wrist leads.
  let turn = Math.asin(
    Math.max(-0.5, Math.min(0.5, (sway.x + forearmOffset * 0.42) / palmLength)),
  );
  const tip = Math.asin(
    Math.max(-0.5, Math.min(0.5, (sway.z * 0.6) / palmLength)),
  );
  const palm = (X, Y, Z) =>
    v(
      sign * X + (joint.x - 0.2 * sign),
      knuckleY + Y + forward,
      knuckleZ + Z + leap,
    )
      .sub(joint)
      .applyAxisAngle(v(0, 1, 0), roll * sign)
      .applyAxisAngle(v(1, 0, 0), -pitch - tip)
      .applyAxisAngle(v(0, 0, 1), turn)
      .add(wrist);
  const tips = hand.fingers.map(({ tip: [x, y, z] }) => v(x - hand.x, y, z));
  // Bones never stretch and fingers open only so far. When a pad is beyond
  // that, the whole hand moves toward it and turns about its middle knuckle.
  // Small steps keep the result a smooth function of the pads. A finger that
  // plays leads the hand. Idle ones hardly pull.
  const from = wrist.clone();
  const pull = hand.fingers.map(({ hold, hit }) => 0.03 + 0.97 * (hold ?? hit)),
    // On its way to a key a finger stays curled, and the hand brings it there.
    use = hand.fingers.map(({ open, hit }) => open ?? hit);
  const step = 0.5 / pull.reduce((a, b) => a + b);
  for (let pass = 0; pass < 60; pass++) {
    const shift = v(0, 0, 0),
      middle = palm(...roots[2]);
    let twist = 0;
    tips.forEach((pad, i) => {
      const line = pad.clone().sub(palm(...roots[i]));
      const off = line.clone().sub(natural(line, i, sign, turn, use[i]));
      off.multiplyScalar(pull[i] * step);
      shift.add(off);
      twist += (pad.x - middle.x) * off.y - (pad.y - middle.y) * off.x;
    });
    if (shift.lengthSq() + twist * twist < 1e-12) break;
    turn = Math.max(-0.5, Math.min(0.5, turn + twist / arm ** 2));
    wrist.add(middle.sub(palm(...roots[2])).add(shift));
    // The hand never drops onto the keys to reach further.
    wrist.z = Math.max(wrist.z, from.z - 0.4);
  }
  forearm.addScaledVector(wrist.clone().sub(from), 0.6);
  const digits = tips.map((pad, i) => {
    const root = palm(...roots[i]);
    // Whatever is still out of reach stays out of reach.
    const tip = natural(pad.clone().sub(root), i, sign, turn, use[i]).add(root);
    return joints(root, tip.distanceTo(pad) < 1e-3 ? pad : tip, i, sign);
  });
  return { digits, wrist, forearm, palm };
}
// Round the corners of a jointed bone chain, so the skin bends in a curve.
// Each sample carries its place along the chain: 1.5 is halfway past joint 1.
const corner = 0.42;
export function centerline(joints, detail) {
  const line = [{ p: joints[0], at: 0 }];
  for (let i = 1; i < joints.length - 1; i++) {
    const [a, b, c] = joints.slice(i - 1, i + 2);
    const cut = corner * Math.min(a.distanceTo(b), b.distanceTo(c));
    const before = cut / a.distanceTo(b),
      after = cut / b.distanceTo(c);
    const from = b.clone().lerp(a, before),
      to = b.clone().lerp(c, after);
    // The skin blends away small angles in the palm, so it needs fewer steps.
    const samples = detail[i - 1];
    for (let k = 0; k <= samples; k++) {
      const u = k / samples;
      line.push({
        p: from
          .clone()
          .multiplyScalar((1 - u) ** 2)
          .addScaledVector(b, 2 * u * (1 - u))
          .addScaledVector(to, u * u),
        at: i + (u < 0.5 ? before * (2 * u - 1) : after * (2 * u - 1)),
      });
    }
  }
  line.push({ p: joints.at(-1), at: joints.length - 1 });
  return line;
}
// Read a value that is given at every joint, with a level curve through each.
function along(values, at) {
  const i = Math.min(values.length - 2, Math.floor(at)),
    u = at - i;
  return values[i] + (values[i + 1] - values[i]) * u * u * (3 - 2 * u);
}
// Skin radius at the hand's base, the knuckle, both finger joints and the pad.
const skin = [
  [0.62, 0.6, 0.47, 0.375, 0.352],
  [0.5, 0.425, 0.35, 0.312, 0.317],
  [0.5, 0.435, 0.36, 0.322, 0.328],
  [0.5, 0.41, 0.337, 0.302, 0.307],
  [0.48, 0.37, 0.303, 0.272, 0.272],
];
// Where the bones of the palm start, across the hand.
const palmX = [0, -0.2, 0.18, 0.55, 0.92];
// How far the skin flows into its neighbors: webbed at the base, free at the tip.
const web = [0.55, 0.4, 0.07, 0.05, 0.05];
// The first bone of the thumb lies in the flesh of the palm.
const thumbWeb = [0.7, 0.7, 0.4, 0.06, 0.05];
// No cell further than this from the surface can cross it.
const reachable = 0.42;
export function surface() {
  const step = 0.096,
    NX = 126,
    NY = 101,
    NZ = 54,
    XY = NX * NY,
    N = XY * NZ;
  const xmin = -6.05,
    ymin = wristY - 1.29,
    zmin = -0.5;
  const field = new Float32Array(N).fill(1),
    // One limb at a time is measured here, then merged into the field.
    limb = new Float32Array(N).fill(1),
    soft = new Float32Array(N),
    // The part of each row that holds anything.
    first = new Int16Array(NY * NZ).fill(NX),
    last = new Int16Array(NY * NZ).fill(-1),
    // The part of each row close enough to the surface to cross it.
    near = new Int16Array(NY * NZ).fill(NX),
    end = new Int16Array(NY * NZ).fill(-1);
  const offsets = [0, 1, 1 + NX, NX, XY, XY + 1, XY + NX + 1, XY + NX];
  const edgeStarts = [0, 1, 3, 0, 4, 5, 7, 4, 0, 1, 2, 3],
    axes = [1, NX, 1, NX, 1, NX, 1, NX, XY, XY, XY, XY];
  const vertex = new Float32Array(36),
    normal = new Float32Array(36);
  const geometry = new BufferGeometry();
  const pos = new Float32Array(3 * 110000),
    norm = new Float32Array(pos.length);
  geometry.setAttribute(
    "position",
    new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage),
  );
  geometry.setAttribute(
    "normal",
    new BufferAttribute(norm, 3).setUsage(DynamicDrawUsage),
  );
  const low = (m, start) => Math.max(0, Math.floor((m - start) / step));
  const high = (m, start, max) =>
    Math.min(max - 1, Math.ceil((m - start) / step));
  let bottom = 0;
  /** Wrap one limb in skin. `flat` squeezes it from top to bottom. */
  function wrap(joints, radii, blends, flat = 1, detail = [2, 4, 4]) {
    const line = centerline(joints, detail);
    let X0 = NX,
      X1 = -1,
      Y0 = NY,
      Y1 = -1,
      Z0 = NZ,
      Z1 = -1;
    for (let s = 0; s + 1 < line.length; s++) {
      const { p: a, at: from } = line[s],
        { p: b, at: to } = line[s + 1];
      const r = along(radii, from),
        R = along(radii, to),
        w = along(blends, from),
        W = along(blends, to);
      const dx = b.x - a.x,
        dy = b.y - a.y,
        dz = (b.z - a.z) / flat;
      const inv = 1 / (dx * dx + dy * dy + dz * dz || 1);
      const flank = 1 / (dy * dy + dz * dz || 1);
      const pad = Math.max(r, R) + Math.max(w, W, 0.2),
        far = pad * pad;
      const x0 = low(Math.min(a.x, b.x) - pad, xmin),
        x1 = high(Math.max(a.x, b.x) + pad, xmin, NX);
      const y0 = Math.max(bottom, low(Math.min(a.y, b.y) - pad, ymin)),
        y1 = high(Math.max(a.y, b.y) + pad, ymin, NY);
      const z0 = low(Math.min(a.z, b.z) - pad * flat, zmin),
        z1 = high(Math.max(a.z, b.z) + pad * flat, zmin, NZ);
      if (x1 < x0 || y1 < y0 || z1 < z0) continue;
      X0 = Math.min(X0, x0);
      X1 = Math.max(X1, x1);
      Y0 = Math.min(Y0, y0);
      Y1 = Math.max(Y1, y1);
      Z0 = Math.min(Z0, z0);
      Z1 = Math.max(Z1, z1);
      for (let k = z0; k <= z1; k++) {
        const z = (zmin + k * step - a.z) / flat;
        for (let j = y0; j <= y1; j++) {
          const y = ymin + j * step - a.y,
            u = y * dy + z * dz;
          // Leave out rows that pass the limb without coming near it.
          const v = Math.max(0, Math.min(1, u * flank)),
            side = (y - v * dy) ** 2 + (z - v * dz) ** 2;
          if (side >= far) continue;
          let p = k * XY + j * NX + x0;
          for (let i = x0; i <= x1; i++, p++) {
            const x = xmin + i * step - a.x;
            let t = (x * dx + u) * inv;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const xx = x - t * dx,
              yy = y - t * dy,
              zz = z - t * dz;
            const square = xx * xx + yy * yy + zz * zz;
            if (square >= far) continue;
            const D = Math.sqrt(square) - r - (R - r) * t;
            if (D < limb[p]) {
              limb[p] = D;
              soft[p] = w + (W - w) * t;
            }
          }
        }
      }
    }
    for (let k = Z0; k <= Z1; k++)
      for (let j = Y0; j <= Y1; j++) {
        const row = k * NY + j;
        first[row] = Math.min(first[row], X0);
        last[row] = Math.max(last[row], X1);
        let p = k * XY + j * NX + X0,
          from = near[row],
          to = end[row];
        for (let i = X0; i <= X1; i++, p++) {
          const D = limb[p];
          if (D === 1) continue;
          limb[p] = 1;
          const prev = field[p],
            w = soft[p],
            h = w - Math.abs(prev - D);
          let value = D < prev ? D : prev;
          if (h > 0) value -= (h * h) / (4 * w);
          field[p] = value;
          if (value <= reachable) {
            if (i < from) from = i;
            if (i > to) to = i;
          }
        }
        near[row] = from;
        end[row] = to;
      }
  }
  /** Nothing nearer to the player than `edge` is on screen, so leave it out. */
  function resurface({ digits, wrist, forearm, palm }, edge = -Infinity) {
    bottom = low(edge - 0.3, ymin);
    for (let row = 0; row < first.length; row++) {
      if (last[row] < 0) continue;
      const p = Math.floor(row / NY) * XY + (row % NY) * NX;
      field.fill(1, p + first[row], p + last[row] + 1);
      first[row] = near[row] = NX;
      last[row] = end[row] = -1;
    }
    // One sleeve from the arm through the wrist to the back of the hand.
    wrap(
      [forearm, wrist, palm(0.12, -1.64, -0.3), palm(0.2, -0.61, -0.3)],
      [1.3, 1.02, 1.32, 1.24],
      [0.5, 0.5, 0.5, 0.5],
      0.5,
      [1, 1],
    );
    // Then every digit in one piece, from inside the palm to the pad.
    digits.forEach((joints, i) => {
      const base = i ? palm(palmX[i], -2.3, -0.42) : palm(-0.35, -2.67, -0.45);
      wrap([base, ...joints], skin[i], i ? web : thumbWeb);
    });
    let count = 0;
    for (let k = 1; k < NZ - 2; k++)
      for (let j = 1; j < NY - 2; j++) {
        const row = k * NY + j;
        const from = Math.max(1, near[row]),
          to = Math.min(NX - 2, end[row] + 1);
        let q = k * XY + j * NX + from;
        for (let i = from; i < to; i++, q++) {
          const D = field[q];
          if (D > reachable || D < -reachable) continue;
          let code = D < 0 ? 1 : 0;
          for (let c = 1; c < 8; c++)
            if (field[q + offsets[c]] < 0) code |= 1 << c;
          const mask = edgeTable[code];
          if (!mask) continue;
          for (let e = 0; e < 12; e++) {
            if (!(mask & (1 << e))) continue;
            const a = q + offsets[edgeStarts[e]],
              delta = axes[e],
              b = a + delta;
            const t = field[a] / (field[a] - field[b]),
              s = 1 - t;
            const m = e * 3;
            vertex[m] = xmin + ((a % NX) + (delta === 1 ? t : 0)) * step;
            vertex[m + 1] =
              ymin +
              ((Math.floor(a / NX) % NY) + (delta === NX ? t : 0)) * step;
            vertex[m + 2] =
              zmin + (Math.floor(a / XY) + (delta === XY ? t : 0)) * step;
            normal[m] =
              (field[a + 1] - field[a - 1]) * s +
              (field[b + 1] - field[b - 1]) * t;
            normal[m + 1] =
              (field[a + NX] - field[a - NX]) * s +
              (field[b + NX] - field[b - NX]) * t;
            normal[m + 2] =
              (field[a + XY] - field[a - XY]) * s +
              (field[b + XY] - field[b - XY]) * t;
          }
          for (let m = code * 16; triTable[m] !== -1; m++) {
            const a = triTable[m] * 3;
            for (let c = 0; c < 3; c++) {
              pos[count] = vertex[a + c];
              norm[count++] = normal[a + c];
            }
          }
        }
      }
    if (count > pos.length) throw Error("geometry budget");
    geometry.setDrawRange(0, count / 3);
    for (const a of [
      geometry.attributes.position,
      geometry.attributes.normal,
    ]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, count);
      a.needsUpdate = true;
    }
  }
  return { geometry, resurface };
}
