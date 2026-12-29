import { describe, expect, it } from "vitest";
import { handProjection } from "../src/hands/scene.js";
import { pianoKeyAt, waterfallGeometry } from "../src/render";
import { instrument } from "../src/hands/plan";
import { centerline, rig, lengths, surface } from "../src/hands/sculpture.js";

function pose(sign, reach = 0) {
  const x = 12;
  const fingers = [-2.25 - 2.15 * reach, -1, 0, 1, 2 + 2.2 * reach].map(
    (offset, i) => ({
      tip: [
        x + sign * offset,
        [0.92, 1.55, 1.8, 1.58, 1.3][i] * (1 - reach) +
          (i === 0 ? 2.24 : 2.35) * reach,
        0.22 + 0.39 * reach,
      ],
      hit: 1,
      flex: 0,
    }),
  );
  return {
    x,
    fingers,
    sign,
    forward: reach,
    roll: 0,
    pitch: 0.066,
    leap: 0,
    forearmOffset: 0,
  };
}

describe.each([-1, 1])("3D piano hand (direction %i)", (sign) => {
  it("leaves room for the middle finger and palm in the overhead view", () => {
    const { digits, wrist } = rig(pose(sign));
    const [root, , , tip] = digits[2];
    // Measurements are in white-key widths.
    expect(tip.y - root.y).toBeGreaterThan(2.4);
    expect(root.y - wrist.y).toBeGreaterThan(3);
    expect(tip.y - wrist.y).toBeLessThan(6.5);
  });

  it("opens the hand without pulling the pads off the keys or stretching the bones", () => {
    for (let i = 0; i <= 10; i++) {
      const hand = pose(sign, i / 10);
      const { digits, wrist } = rig(hand);
      expect(wrist.x).toBeCloseTo(0.2 * sign);
      digits.forEach((points, index) => {
        const tip = points[3];
        expect([tip.x + hand.x, tip.y, tip.z]).toEqual(hand.fingers[index].tip);
        lengths[index].forEach((length, j) => {
          expect(points[j].distanceTo(points[j + 1])).toBeCloseTo(length, 5);
        });
      });
    }
  });
});

describe.each([-1, 1])("glass skin (direction %i)", (sign) => {
  // Triangles that share a corner belong to the same piece.
  function pieces(geometry) {
    const at = geometry.attributes.position.array,
      count = geometry.drawRange.count;
    const parent = new Map();
    const root = (key) => {
      while (parent.get(key) !== key) key = parent.get(key);
      return key;
    };
    for (let i = 0; i < count; i += 3) {
      const keys = [0, 1, 2].map((c) => {
        const p = 3 * (i + c);
        const key = [at[p], at[p + 1], at[p + 2]]
          .map((x) => Math.round(x * 2000))
          .join();
        if (!parent.has(key)) parent.set(key, key);
        return key;
      });
      parent.set(root(keys[1]), root(keys[0]));
      parent.set(root(keys[2]), root(keys[0]));
    }
    return [...parent.keys()].filter((key) => parent.get(key) === key).length;
  }

  it("covers the whole hand in one piece and leaves nothing of the last pose", () => {
    const { geometry, resurface } = surface();
    resurface(rig(pose(sign)));
    const count = geometry.drawRange.count;
    const first = geometry.attributes.position.array.slice(0, 3 * count);
    expect(count).toBeGreaterThan(20000);
    expect(pieces(geometry)).toBe(1);
    resurface(rig(pose(sign, 1)));
    expect(pieces(geometry)).toBe(1);
    resurface(rig(pose(sign)));
    expect(geometry.drawRange.count).toBe(count);
    expect(geometry.attributes.position.array.slice(0, 3 * count)).toEqual(
      first,
    );
  });

  it("bends the fingers in a curve instead of at a corner", () => {
    const { digits } = rig(pose(sign));
    for (const joints of digits.slice(1)) {
      const points = centerline(joints, [4, 4]).map(({ p }) => p);
      expect(points.at(-1)).toEqual(joints[3]);
      const steps = points.slice(1).map((p, i) => p.clone().sub(points[i]));
      const sharpest = Math.max(
        ...steps.slice(1).map((step, i) => step.angleTo(steps[i])),
      );
      const corner = joints[2]
        .clone()
        .sub(joints[1])
        .angleTo(joints[1].clone().sub(joints[0]));
      expect(corner).toBeGreaterThan(0.4);
      expect(sharpest).toBeLessThan(corner * 0.5);
    }
  });
});

describe("hand projection over a responsive keyboard", () => {
  function project(height, whiteWidth) {
    const keyboard = waterfallGeometry(height, whiteWidth);
    const camera = handProjection(whiteWidth, keyboard);
    const pixels = height / (camera.top - camera.bottom);
    const y = ({ y, z }) =>
      (camera.top - y * Math.cos(0.21) - z * Math.sin(0.21)) * pixels;
    return { keyboard, camera, pixels, y };
  }

  it("keeps a full-length middle finger on the wide 22-key lesson view", () => {
    const whiteWidth = 1908 / 22;
    const { y, pixels } = project(721.5, whiteWidth);
    expect(pixels / whiteWidth).toBeCloseTo(0.9);
    for (const sign of [-1, 1]) {
      const [root, , , tip] = rig(pose(sign)).digits[2];
      expect(y(root) - y(tip)).toBeGreaterThan(whiteWidth * 2);
    }
  });

  it.each([
    [721.5, 1908, 84],
    [694.5, 1390, 96],
    [181, 554, 84],
    [633, 368, 84],
    [240, 1800, 84],
  ])(
    "keeps fingertip contacts and shadows aligned at height %f and width %f",
    (height, width, highest) => {
      const song = { notes: [{ pitch: highest }] };
      const layout = instrument(song);
      const { y, keyboard, camera } = project(height, width / layout.width);
      // White keys extend between the black ones. Exercise the actual
      // hit test at the front and rear contact limits of every key.
      for (const key of layout.keys) {
        for (const depth of key.black ? [2.24, 2.47] : [0.52, 1.8]) {
          for (const radius of [0.285, 0.364]) {
            const hit = y({
              y: depth,
              z: radius - 0.115 + (key.black ? 0.39 : 0),
            });
            expect(
              pianoKeyAt(song, key.cx / layout.width, hit, height, width),
            ).toBe(key.pitch);
          }
        }
      }
      for (const depth of [-1, 0, 1, 2.47])
        expect((camera.shadowY(depth) * keyboard.keyHeight) / 5.35).toBeCloseTo(
          y({ y: depth, z: 0 }),
        );
    },
  );
});
