// A continuous iso-surface around articulated phalanges, thenar pad, palm and wrist.
// Only the local volume around each hand is sampled.
import {
  BufferGeometry,
  BufferAttribute,
  DynamicDrawUsage,
  Vector3,
} from "three";
import { edgeTable, triTable } from "three/addons/objects/MarchingCubes.js";
const v = (...args) => new Vector3(...args);
const Z = v(0, 0, 1);
export const lengths = [
  [1.71, 1.32, 1.04],
  [1.55, 1.12, 0.83],
  [1.68, 1.21, 0.87],
  [1.57, 1.12, 0.82],
  [1.45, 1.07, 0.82],
];
// Solve the proximal joint by the cosine rule. Couple the last two segments
// at a fixed flexion, keeping the distal pad at the requested contact point.
function joints(root, tip, f, sign, hit, flex) {
  const [a, b, c] = lengths[f],
    curl = (f === 0 ? 0.21 : 0.29) + (1 - hit) * (0.12 + 0.022 * f) + flex;
  const distal = Math.sqrt(b * b + c * c + 2 * b * c * Math.cos(curl));
  const axis = tip.clone().sub(root),
    d = axis.length();
  axis.normalize();
  const up = f === 0 ? v(-sign * 0.37, 0.13, 0.96) : Z.clone();
  up.addScaledVector(axis, -up.dot(axis)).normalize();
  const bend = Math.acos(
    Math.max(-1, Math.min(1, (a * a + d * d - distal * distal) / (2 * a * d))),
  );
  const j1 = root
    .clone()
    .addScaledVector(axis, a * Math.cos(bend))
    .addScaledVector(up, a * Math.sin(bend));
  const u = tip.clone().sub(j1).normalize();
  const n = up.clone().addScaledVector(u, -up.dot(u)).normalize();
  const delta = Math.asin((c * Math.sin(curl)) / distal);
  const j2 = j1
    .clone()
    .addScaledVector(u, b * Math.cos(delta))
    .addScaledVector(n, b * Math.sin(delta));
  return [root, j1, j2, tip];
}
// The key contacts are fixed by the motion plan. Extend back toward the
// player so the fingers have room to unfold without moving the pads.
const knuckleY = -0.82;
const palmLength = 3.36;
const wristY = knuckleY - palmLength;
export function rig(hand) {
  const { sign, roll, pitch, forward, leap, forearmOffset } = hand;
  // Articulate the palm from the wrist, with the arm pointing back to the seat.
  const wrist = v(
    0.2 * sign + forearmOffset * 0.35,
    wristY + forward * 0.18,
    1.29 + leap,
  );
  const forearm = v(
    0.15 * sign + forearmOffset,
    wristY - 2.47,
    1.11 + leap * 0.5,
  );
  const palm = (X, Y, Z) =>
    v(
      sign * X * 1.08,
      knuckleY + Y * (palmLength / 2.77) + forward * 0.8,
      1.64 + Z + leap,
    )
      .sub(wrist)
      .applyAxisAngle(v(0, 1, 0), roll * sign)
      .applyAxisAngle(v(1, 0, 0), -pitch)
      .add(wrist);
  // Fan the outer metacarpals out for wide intervals. Keep the wrist
  // planted and the bone lengths constant even on a black-key octave.
  const spread = (i) =>
    Math.max(0, Math.abs(hand.fingers[i].tip[0] - hand.x) - 2) * 0.1;
  const roots = [
    [-1.39 - spread(0), -1.14 + 0.84 * forward, -0.51],
    [-0.84, -0.04, -0.025],
    [0, 0, 0],
    [0.81, -0.079, -0.1],
    [1.65 + spread(4), -0.19 + 0.45 * forward, -0.24],
  ];
  const digits = hand.fingers.map(({ tip, hit, flex }, i) => {
    return joints(
      palm(...roots[i]),
      v(tip[0] - hand.x, tip[1], tip[2]),
      i,
      sign,
      hit,
      flex,
    );
  });
  return { digits, wrist, forearm, palm, sign, forward };
}
export function surface() {
  const step = 0.096,
    NX = 110,
    NY = 97,
    NZ = 54,
    XY = NX * NY,
    N = XY * NZ;
  const xmin = -5.28,
    ymin = wristY - 1.29,
    zmin = -0.5;
  const field = new Float32Array(N),
    offsets = [0, 1, 1 + NX, NX, XY, XY + 1, XY + NX + 1, XY + NX];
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
  function bone(a, b, r, R, blend = 0.12, sx = 1, sy = 1, sz = 1) {
    const ax = a.x,
      ay = a.y,
      az = a.z;
    const dx = (b.x - ax) / sx,
      dy = (b.y - ay) / sy,
      dz = (b.z - az) / sz;
    const inv = 1 / (dx * dx + dy * dy + dz * dz || 1);
    const pad = Math.max(r, R) + 0.2;
    const low = (m, start) => Math.max(0, Math.floor((m - start) / step));
    const high = (m, start, max) =>
      Math.min(max - 1, Math.ceil((m - start) / step));
    const x0 = low(Math.min(ax, b.x) - pad * sx, xmin),
      x1 = high(Math.max(ax, b.x) + pad * sx, xmin, NX);
    const y0 = low(Math.min(ay, b.y) - pad * sy, ymin),
      y1 = high(Math.max(ay, b.y) + pad * sy, ymin, NY);
    const z0 = low(Math.min(az, b.z) - pad * sz, zmin),
      z1 = high(Math.max(az, b.z) + pad * sz, zmin, NZ);
    for (let k = z0; k <= z1; k++) {
      const z = (zmin + k * step - az) / sz;
      for (let j = y0; j <= y1; j++) {
        const y = (ymin + j * step - ay) / sy,
          u = y * dy + z * dz;
        let p = k * XY + j * NX + x0;
        for (let i = x0; i <= x1; i++, p++) {
          const x = (xmin + i * step - ax) / sx;
          const t = Math.max(0, Math.min(1, (x * dx + u) * inv));
          const xx = x - t * dx,
            yy = y - t * dy,
            zz = z - t * dz;
          const D = Math.sqrt(xx * xx + yy * yy + zz * zz) - r - (R - r) * t;
          const prev = field[p],
            h = Math.max(0, blend - Math.abs(prev - D));
          field[p] = Math.min(D, prev) - (h * h) / (4 * blend);
        }
      }
    }
  }
  function resurface({ digits, wrist, forearm, palm, sign, forward }) {
    field.fill(1);
    const b = palm;
    // Wrist, heel and the arch of the metacarpals.
    bone(forearm, wrist, 1.35, 1.055, 0.38, 1, 1, 0.63);
    bone(
      b(0.18, -2.38, -0.37),
      b(0.32, -1.22, -0.21),
      1.21,
      1.53,
      0.35,
      1,
      0.89,
      0.4,
    );
    bone(
      b(-0.84, -0.47, -0.15),
      b(1.46, -0.6, -0.29),
      0.69,
      0.6,
      0.32,
      1,
      1.21,
      0.76,
    );
    bone(
      b(-0.62, -1.98, -0.53),
      b(-1.32, -1.02 + 0.66 * forward, -0.44),
      0.61,
      0.55,
      0.27,
      0.93,
      1,
      1,
    );
    for (let i = 0; i < 5; i++) {
      const [a, j, k, t] = digits[i];
      const r = [0.395, 0.344, 0.354, 0.331, 0.299][i];
      if (i)
        bone(
          b(a.x * sign * 0.49 + 0.18, -1.84, -0.23),
          a,
          r * 1.38,
          r * 1.105,
          0.245,
          1,
          1,
          1.04,
        );
      bone(a, j, r * 1.04, r * 0.94, 0.145);
      bone(j, k, r * 0.961, r * 0.84, 0.098);
      bone(k, t, r * 0.83, [0.352, 0.317, 0.328, 0.307, 0.272][i], 0.082);
    }
    let count = 0;
    for (let k = 1; k < NZ - 2; k++)
      for (let j = 1; j < NY - 2; j++) {
        let q = k * XY + j * NX + 1;
        for (let i = 1; i < NX - 2; i++, q++) {
          const D = field[q];
          if (D > 0.42 || D < -0.42) continue;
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
