// The build of the hand, in white-key widths (about 23.5 mm). The motion plan
// uses it to move the palm to where the fingers can reach, and the sculpture to
// draw them. Digits run from the thumb to the little finger.

/** From the wrist to the middle knuckle. */
export const palmLength = 3.36;
/** Where the middle knuckle rests, seen from the front edge of the keys. */
export const knuckleY = -0.8;
/** How high it rests above the keys. */
export const knuckleZ = 1.7;
/** Bone lengths in the proportions of an adult hand. The first bone of the
 * thumb lies in the flesh of the palm, so only its last two stand free. */
export const lengths = [
  [1.6, 1.18, 0.95],
  [1.42, 0.93, 0.75],
  [1.62, 1.06, 0.82],
  [1.51, 1.0, 0.8],
  [1.2, 0.76, 0.7],
];
/** Where each digit starts, from the middle knuckle: across, along and up. The
 * thumb starts close to the wrist, the others at their knuckles. */
export const roots = [
  [-0.72, -2.12, -0.5],
  [-0.84, -0.05, -0.025],
  [0, 0, 0],
  [0.81, -0.1, -0.1],
  [1.6, -0.29, -0.24],
];
/** How far each digit opens to the side, in radians from the line of the hand.
 * Negative is toward the thumb. */
export const splay = [
  [-1.12, 0.32],
  [-0.36, 0.26],
  [-0.27, 0.27],
  [-0.24, 0.5],
  [-0.2, 0.84],
];
