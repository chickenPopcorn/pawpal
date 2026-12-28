import { describe, expect, it } from "vitest";
import { rig, lengths } from "../src/hands/sculpture.js";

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
