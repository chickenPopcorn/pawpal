import { describe, expect, it } from "vitest";
import { handProjection } from "../src/hands/scene.js";
import { pianoKeyAt, waterfallGeometry } from "../src/render";
import { instrument, pairedPose, prepare } from "../src/hands/plan";
import { centerline, rig, lengths, surface } from "../src/hands/sculpture.js";

function pose(sign, reach = 0) {
  const x = 12;
  const fingers = [-2.25 - 2.15 * reach, -1, 0, 1, 2 + 2.2 * reach].map(
    (offset, i) => ({
      tip: [
        x + sign * offset,
        [0.56, 1.55, 1.8, 1.58, 1.3][i] * (1 - reach) +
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
    expect(tip.y - root.y).toBeGreaterThan(2);
    expect(root.y - wrist.y).toBeGreaterThan(3);
    expect(tip.y - wrist.y).toBeLessThan(6.5);
  });

  it("opens the hand without pulling the pads off the keys or stretching the bones", () => {
    for (let i = 0; i <= 10; i++) {
      const hand = pose(sign, i / 10);
      const { digits } = rig(hand);
      const wide = Math.abs(hand.fingers[4].tip[0] - hand.fingers[0].tip[0]);
      digits.forEach((points, index) => {
        const [x, y, z] = hand.fingers[index].tip,
          tip = points[3];
        const off = Math.hypot(tip.x + hand.x - x, tip.y - y, tip.z - z);
        // Every pad stays put up to an octave. Beyond that a pad may fall
        // short, but never by as much as half a key.
        expect(off).toBeLessThan(wide <= 7 ? 0.01 : 0.5);
        lengths[index].forEach((length, j) => {
          expect(points[j].distanceTo(points[j + 1])).toBeCloseTo(length, 2);
        });
      });
    }
  });
});

describe("natural hand in every pose", () => {
  const songs = {
    // The motif that showed a little finger as long as a thumb: it holds a low
    // note while the hand stays under the notes an octave higher.
    "a broken tenth": [
      [45, 5],
      [57, 2],
      [64, 1],
      [60, 4],
      [69, 1],
      [60, 4],
      [64, 2],
      [60, 4],
    ].map(([pitch, finger], i) => [[pitch, finger, i * 0.29]]),
    "a five-finger position": [
      [
        [48, 5, 0],
        [50, 4, 0],
        [52, 3, 0],
        [53, 2, 0],
        [55, 1, 0],
      ],
    ],
    "white and black octaves": [48, 49, 53, 54].map((low, i) => [
      [low, 5, i * 0.6],
      [low + 12, 1, i * 0.6],
    ]),
    "black keys": [
      [
        [49, 4, 0],
        [51, 3, 0],
        [54, 2, 0],
      ],
      [
        [49, 5, 0.6],
        [54, 1, 0.6],
      ],
    ],
  };
  function play(chords, side) {
    const notes = chords.flat().map(([pitch, finger, at], i) => ({
      id: String(i),
      // The right hand plays the mirror image: the keys around D match up.
      pitch: side ? 124 - pitch : pitch,
      start: 0.5 + at,
      end: 0.5 + at + 0.28,
      soundEnd: 0.5 + at + 0.28,
      track: side,
      channel: 0,
      velocity: 0.6,
      finger,
      fingerHand: ["left", "right"][side],
    }));
    const tracks = ["left", "right"].map((hand, id) => ({ id, hand }));
    const plan = prepare({ notes, tracks });
    expect(plan.gaps).toEqual([]);
    return plan;
  }
  const flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  it.each([
    ["left", 0],
    ["right", 1],
  ])(
    "keeps the waiting %s index finger curled while the little finger plays",
    (_, side) => {
      const { plans, notes } = play(songs["a broken tenth"], side);
      const low = notes.find((n) => n.index === 4);
      for (let t = low.t; t < low.t + 0.2; t += 1 / 60) {
        const [root, , , tip] = rig(pairedPose(plans, t)[side]).digits[1];
        const full = lengths[1].reduce((sum, length) => sum + length);
        // The hand carries it to its next key. It must not stretch ahead.
        expect(root.distanceTo(tip) / full).toBeLessThan(0.85);
      }
    },
  );

  describe.each(Object.entries(songs))("%s", (_, chords) => {
    it.each([
      ["left", 0],
      ["right", 1],
    ])("keeps the %s hand in proportion", (_, side) => {
      const { plans } = play(chords, side),
        sign = side ? 1 : -1,
        end = 1 + chords.at(-1)[0][2];
      for (let t = 0.3; t < end; t += 1 / 60) {
        const { digits, wrist } = rig(pairedPose(plans, t)[side]);
        const knuckle = digits[2][0],
          palm = knuckle.distanceTo(wrist);
        const long = digits.map((joints) =>
          joints
            .slice(1)
            .reduce((sum, joint, i) => sum + joint.distanceTo(joints[i]), 0),
        );
        // Adult hands: the middle finger is about as long as the palm, the
        // index and ring fingers are a little shorter, the little finger a
        // quarter shorter.
        const middle = long[2];
        expect(middle / palm).toBeGreaterThan(0.9);
        expect(middle / palm).toBeLessThan(1.1);
        for (const i of [1, 3]) {
          expect(long[i] / middle).toBeGreaterThan(0.84);
          expect(long[i] / middle).toBeLessThan(0.97);
        }
        expect(long[4] / middle).toBeGreaterThan(0.7);
        expect(long[4] / middle).toBeLessThan(0.82);
        // Laid along the hand, a thumb ends about halfway up the index finger.
        const past = long[0] - digits[0][0].distanceTo(digits[1][0]);
        expect(past / long[1]).toBeGreaterThan(0.35);
        expect(past / long[1]).toBeLessThan(0.58);
        // No digit opens further to the side than a hand can.
        const line = Math.atan2(knuckle.x - wrist.x, knuckle.y - wrist.y);
        const most = [70, 27, 27, 35, 55];
        digits.forEach(([root, , , tip], i) => {
          if (flat(root, tip) < 0.5) return;
          const open = Math.atan2(tip.x - root.x, tip.y - root.y) - line;
          expect((Math.abs(open) * 180) / Math.PI).toBeLessThan(most[i]);
        });
        // The thumb and index finger never lie on top of each other.
        expect(flat(digits[0][3], digits[1][3])).toBeGreaterThan(0.6);
        expect(sign * (digits[1][3].x - digits[0][3].x)).toBeGreaterThan(0);
      }
    });

    it("still puts every playing finger on its key", () => {
      for (const side of [0, 1]) {
        const { plans, notes } = play(chords, side);
        for (const n of notes) {
          const hand = pairedPose(plans, n.t)[side],
            tip = rig(hand).digits[n.index][3];
          expect(Math.abs(tip.x + hand.x - n.key.cx)).toBeLessThan(0.05);
        }
      }
    });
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
      expect(y(root) - y(tip)).toBeGreaterThan(whiteWidth * 1.6);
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
