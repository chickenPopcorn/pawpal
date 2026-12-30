import { palette } from "./palette";
import { noteName, suggestedFinger, type Note, type Song } from "./song";
import type { Group, MidiState, Practice } from "./engine";
import { createMeterMap } from "./notation";
import { createBeatClock } from "./timeline";
export const scoreFont = '"Libre Baskerville", Baskerville, Georgia, serif';
const ranges = new WeakMap<Song, [number, number]>();
const beatTimelines = new WeakMap<
  Song,
  {
    clock: ReturnType<typeof createBeatClock>;
    meter: ReturnType<typeof createMeterMap>;
  }
>();
const waitGroups = new WeakMap<
  Group,
  { ids: Set<string>; targets: Map<number, Note> }
>();
const selections = new WeakMap<Note[], Set<string>>();
/** Limit Canvas work on dense files; the full note set still drives practice and audio. */
export const MAX_VISIBLE_NOTES = 4096;
export const KEYBOARD_HEIGHT = 132;
export const BLACK_KEY_HEIGHT = 88;
const blackKeyHeight = (height: number) =>
  (height * BLACK_KEY_HEIGHT) / KEYBOARD_HEIGHT;
/** Smallest finger number drawn on a note bar narrower than its usual label. */
const MIN_NARROW_LABEL = 9;
/** Smallest label size; a label that cannot fit at this size is left off. */
export const MIN_LABEL = 7;
export const rightColor = palette["right-hand"],
  leftColor = palette["left-hand"],
  /** The teacher duet, drawn faintly behind both hands. */
  duetColor = palette["teacher-note"],
  DUET_ALPHA = 0.25;
/** Darker hand colours for text on white keys, which the fills fail (2.5-3:1). */
export const rightText = palette["accent-text"],
  leftText = palette["left-text"],
  labelColor = palette.muted;
export const black = (pitch: number) => [1, 3, 6, 8, 10].includes(pitch % 12);
export function keyLayout(min: number, max: number) {
  const whites: number[] = [];
  for (let p = min; p <= max; p++) if (!black(p)) whites.push(p);
  return Array.from({ length: max - min + 1 }, (_, i) => {
    const pitch = min + i;
    const b = black(pitch),
      index = b ? whites.indexOf(pitch - 1) : whites.indexOf(pitch);
    return {
      pitch,
      black: b,
      x: (index + (b ? 0.72 : 0)) / whites.length,
      width: (b ? 0.56 : 1) / whites.length,
    };
  });
}
/**
 * The keys to show: whole octaves around the student's notes, at least C3 to
 * C6. The duet never widens them: it draws only where it falls on these keys.
 */
export function range(song: Song): [number, number] {
  const cached = ranges.get(song);
  if (cached) return cached;
  let lo = 48,
    hi = 84;
  for (const note of song.notes) {
    lo = Math.min(lo, note.pitch);
    hi = Math.max(hi, note.pitch);
  }
  const result: [number, number] = [
    Math.max(0, Math.floor(lo / 12) * 12),
    Math.min(127, Math.ceil(hi / 12) * 12),
  ];
  ranges.set(song, result);
  return result;
}
/** The dark ledge below the keys while no hands reach over them. */
const LEDGE = 10;
/**
 * One geometry for drawing, camera projection and pointer input. The 3D hands
 * need an apron below the keys for their palms; without them that space goes
 * to the falling notes.
 */
export function waterfallGeometry(
  height: number,
  whiteWidth: number,
  hands = true,
) {
  const keyHeight = Math.min(
    height,
    Math.max(96, Math.min(288, height * 0.36, whiteWidth * 6.25)),
  );
  const apron = Math.min(
    keyHeight * 0.58,
    Math.max(0, (height - keyHeight) * 0.25),
    hands ? Infinity : LEDGE,
  );
  return {
    keyHeight,
    blackHeight: keyHeight * 0.614,
    fall: height - keyHeight - apron,
    apron,
  };
}
export function pianoKeyAt(
  song: Song,
  x: number,
  y: number,
  height: number,
  waterfallWidth?: number,
  hands = true,
) {
  const keys = keyLayout(...range(song));
  const {
    fall: top,
    blackHeight,
    keyHeight,
  } = waterfallWidth
    ? waterfallGeometry(height, waterfallWidth * keys[0].width, hands)
    : {
        fall: height - KEYBOARD_HEIGHT,
        blackHeight: BLACK_KEY_HEIGHT,
        keyHeight: KEYBOARD_HEIGHT,
      };
  if (y < top || y > top + keyHeight || x < 0 || x > 1) return undefined;
  return (
    keys.find(
      (key) =>
        key.black &&
        y < top + blackHeight &&
        x >= key.x &&
        x < key.x + key.width,
    ) || keys.find((key) => !key.black && x >= key.x && x < key.x + key.width)
  )?.pitch;
}

const keyboardPaints = new WeakMap<
  CanvasRenderingContext2D,
  {
    key: string;
    white: CanvasGradient;
    black: CanvasGradient;
  }
>();
export function keyboardColors(
  c: CanvasRenderingContext2D,
  top: number,
  dpr: number,
  waterfall?: ReturnType<typeof waterfallGeometry>,
  keyHeight = KEYBOARD_HEIGHT,
) {
  const key = `${top}:${dpr}:${waterfall?.keyHeight ?? "compact"}:${keyHeight}`;
  const cached = keyboardPaints.get(c);
  if (cached?.key === key) return cached;
  const white = c.createLinearGradient(
    0,
    top,
    0,
    top + (waterfall?.keyHeight ?? keyHeight),
  );
  (waterfall
    ? ([
        [0, "#6f7d99"],
        [0.2, "#aeb6cd"],
        [0.8, "#e6e8f3"],
        [1, "#f0f1fb"],
      ] as const)
    : ([
        [0, "#e6e5e1"],
        [0.12, "#fffefa"],
        [0.7, "#ffffff"],
        [0.94, "#f2f1ec"],
        [1, "#d7d6d0"],
      ] as const)
  ).forEach(([stop, color]) => white.addColorStop(Number(stop), String(color)));
  const black = c.createLinearGradient(
    0,
    top,
    0,
    top + (waterfall?.blackHeight ?? blackKeyHeight(keyHeight)),
  );
  (waterfall
    ? ([
        [0, "#060810"],
        [0.82, "#222738"],
        [0.94, "#111522"],
        [0.96, "#a9b8d8"],
        [1, "#151923"],
      ] as const)
    : ([
        [0, "#4c4f59"],
        [0.1, "#333640"],
        [0.65, "#1a1d25"],
        [0.86, "#292d37"],
        [1, "#101219"],
      ] as const)
  ).forEach(([stop, color]) => black.addColorStop(Number(stop), String(color)));
  const paint = { key, white, black };
  keyboardPaints.set(c, paint);
  return paint;
}
export function keyOutline(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.min(radius, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + w, y);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.closePath();
}
function noteLabel(
  c: CanvasRenderingContext2D,
  text: string,
  size: number,
  weight: number,
) {
  const font = `${weight} ${size}px ${scoreFont}`;
  c.font = font;
  const metrics = c.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent ?? size * 0.8;
  const descent = metrics.actualBoundingBoxDescent ?? size * 0.2;
  return {
    text,
    font,
    width: metrics.width,
    ascent,
    descent,
    height: ascent + descent,
  };
}
/** Shrinks a label to fit, since a fillText maxWidth squeezes the glyphs. */
export function fittedSize(
  c: CanvasRenderingContext2D,
  text: string,
  size: number,
  weight: number,
  maxWidth: number,
) {
  const { width } = noteLabel(c, text, size, weight);
  return width > maxWidth ? (size * maxWidth) / width : size;
}
export type KeyboardFrame = {
  geometry: ReturnType<typeof waterfallGeometry>;
  lights: Map<number, { color: string; pressed: boolean }>;
};
const darkHands = { left: "#5ed5bd", right: "#af90ff" };
/** Shared by the fallback keys, WebGL keys and the strike effects. */
export function keyLights(
  listening: ReadonlyMap<number, Note>,
  targets: ReadonlyMap<number, Note> | undefined,
  hands: ReadonlyMap<number, string>,
  down: ReadonlySet<number>,
  time: number,
  wrongPitch?: number,
) {
  const lights: KeyboardFrame["lights"] = new Map();
  for (const [pitch, n] of listening)
    lights.set(pitch, {
      color: hands.get(n.track) === "left" ? darkHands.left : darkHands.right,
      pressed: n.end > time,
    });
  for (const pitch of down) {
    const target = targets?.get(pitch);
    const color = target
      ? hands.get(target.track) === "left"
        ? darkHands.left
        : darkHands.right
      : pitch === wrongPitch
        ? "#ff886c"
        : "#879cff";
    lights.set(pitch, { color, pressed: true });
  }
  return lights;
}

/** What the waterfall and keyboard show. */
export interface PianoScene {
  /** Fit the playable part to a compact dock under the fullscreen score. */
  keysOnly?: boolean;
  waterfall?: {
    seconds: number;
    reducedMotion: boolean;
    hands?: boolean;
    paintKeys?: (frame: KeyboardFrame) => boolean;
  };
  song: Song;
  /** The notes of the hands being practiced. */
  notes: Note[];
  position: number;
  input: MidiState;
  practice: Practice;
  /** Note names on the notes and keys. */
  names: boolean;
  /** Wait for me is holding at a chord: mark its notes and keys. */
  waiting: boolean;
  /** Listen: light the keys it plays. */
  listen: boolean;
  /** The teacher duet while Duet is on, drawn only on the student's keys. */
  duet?: readonly Note[];
}
export function draw(
  canvas: HTMLCanvasElement,
  {
    song,
    notes,
    position,
    input,
    practice,
    names,
    waiting,
    listen,
    duet = [],
    keysOnly = false,
    waterfall,
  }: PianoScene,
) {
  const rect = canvas.getBoundingClientRect(),
    dpr = window.devicePixelRatio || 1,
    width = rect.width,
    // Keep the legacy minimum for very short phones, but rasterize larger
    // score keyboards at their actual resolution instead of stretching text.
    height = keysOnly ? Math.max(KEYBOARD_HEIGHT, rect.height) : rect.height;
  if (
    canvas.width !== Math.round(width * dpr) ||
    canvas.height !== Math.round(height * dpr)
  ) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const c = canvas.getContext("2d");
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const keys = keyLayout(...range(song));
  const layout = waterfallGeometry(
    height,
    width * keys[0].width,
    waterfall?.hands,
  );
  const keyHeight = keysOnly
      ? height
      : waterfall
        ? layout.keyHeight
        : KEYBOARD_HEIGHT,
    fall = waterfall ? layout.fall : height - keyHeight,
    seconds = waterfall?.seconds ?? 5,
    px = fall / seconds,
    geometry = new Map(keys.map((k) => [k.pitch, k]));
  if (waterfall) {
    c.clearRect(0, 0, width, height);
    const sky = c.createLinearGradient(0, 0, width, 0);
    sky.addColorStop(0, "#0a1020");
    sky.addColorStop(0.28, "#112c35");
    sky.addColorStop(0.51, "#111628");
    sky.addColorStop(0.75, "#211d43");
    sky.addColorStop(1, "#0b1123");
    c.fillStyle = sky;
    c.fillRect(0, 0, width, fall);
    const haze = c.createLinearGradient(0, 0, 0, fall);
    haze.addColorStop(0, "#070c19d9");
    haze.addColorStop(1, "#080f2100");
    c.fillStyle = haze;
    c.fillRect(0, 0, width, fall);
    c.font = "600 11px system-ui";
    c.fillStyle = "#9ba9ce";
    c.textAlign = "center";
    for (const key of keys)
      if (key.pitch % 12 === 0 && !key.black)
        c.fillText(
          noteName(key.pitch),
          Math.min(width - 11, Math.max(11, (key.x + key.width / 2) * width)),
          fall - 6,
        );
  } else {
    c.fillStyle = "#eeedf5";
    c.fillRect(0, 0, width, fall);
  }
  for (const k of keys)
    if (!k.black) {
      c.strokeStyle = waterfall
        ? k.pitch % 12 === 0
          ? "#b6c6ef29"
          : "#bac4ff10"
        : k.pitch % 12 === 0
          ? "#cfccdf"
          : "#e2dfec";
      c.beginPath();
      c.moveTo(k.x * width, 0);
      c.lineTo(k.x * width, fall);
      c.stroke();
    }
  // Beat grid follows the actual tempo map, including changes.
  let timeline = beatTimelines.get(song);
  if (!timeline) {
    timeline = {
      clock: createBeatClock(song.ppq, song.tempos),
      meter: createMeterMap(song),
    };
    beatTimelines.set(song, timeline);
  }
  const { clock, meter } = timeline;
  const leadIn = meter.leadIn;
  const currentBeat = clock.at(position) - leadIn;
  const initialBar = meter.at(currentBeat);
  let beat =
    currentBeat < 0
      ? Math.floor(currentBeat)
      : initialBar.start +
        Math.floor(initialBar.offset / initialBar.beatUnit) *
          initialBar.beatUnit;
  const beatLabels: { text: string; y: number }[] = [];
  // Keep the work bounded even at extreme tempos or small written note units.
  for (let i = 0; i < 128; i++) {
    const t = clock.time(beat + leadIn);
    if (t > position + seconds) break;
    const y = fall - (t - position) * px;
    const bar = meter.at(beat);
    const barStart = beat >= 0 && Math.abs(beat - bar.start) < 1e-9;
    c.strokeStyle = waterfall
      ? barStart
        ? "#b6c6ef25"
        : "#bac4ff0c"
      : barStart
        ? "#c4bdd6"
        : "#dcd8e8";
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(width, y);
    c.stroke();
    if (barStart) {
      const writtenBeat =
        bar.writtenBeat + (bar.start - bar.beat) / bar.beatUnit;
      const text = "beat " + String(writtenBeat + 1);
      // The dark waterfall names each C just above the keys. A bar label rests
      // on top of those names, and leaves once its line reaches the keys.
      if (!waterfall) beatLabels.push({ text, y: y - 5 });
      else if (y <= fall + 0.5)
        beatLabels.push({ text, y: Math.min(y - 5, fall - 22) });
    }
    beat =
      beat < 0 ? Math.min(0, beat + 1) : Math.min(bar.end, beat + bar.beatUnit);
  }
  const group = waiting ? practice.gate : undefined;
  let expected = group ? waitGroups.get(group) : undefined;
  if (group && !expected) {
    const ids = new Set<string>(),
      targets = new Map<number, Note>();
    for (const note of group.notes) {
      ids.add(note.id);
      targets.set(note.pitch, note);
    }
    expected = { ids, targets };
    waitGroups.set(group, expected);
  }
  const hands = new Map(song.tracks.map((track) => [track.id, track.hand]));
  /** The keys Listen is playing now, by pitch. */
  const listening = new Map<number, Note>();
  const rendered = new Set<string>();
  let selectedIds = selections.get(notes);
  if (!selectedIds) {
    selectedIds = new Set(notes.map((note) => note.id));
    selections.set(notes, selectedIds);
  }
  const activeNotes: Note[] = [];
  const dimmedNotes: Note[] = [];
  const collect = (n: Note, active: boolean) => {
    if (rendered.size >= MAX_VISIBLE_NOTES) return;
    const k = geometry.get(n.pitch);
    if (!k || n.end < position || n.start > position + seconds) return;
    const hand = hands.get(n.track);
    const shape = `${active}:${n.pitch}:${n.start}:${n.end}:${hand}`;
    if (rendered.has(shape)) return;
    rendered.add(shape);
    (active ? activeNotes : dimmedNotes).push(n);
  };
  // Reserve the drawing budget for the practiced hand before adding context.
  // Listen highlights still scan every selected note, including dense passages.
  for (const n of notes) {
    if (
      listen &&
      n.start <= position &&
      n.soundEnd > position &&
      (!listening.has(n.pitch) ||
        (waterfall && listening.get(n.pitch)!.start < n.start))
    )
      listening.set(n.pitch, n);
    collect(n, true);
  }
  for (const n of song.notes) {
    if (rendered.size >= MAX_VISIBLE_NOTES) break;
    if (selectedIds.has(n.id)) continue;
    const hand = hands.get(n.track);
    // Tracks assigned to Skip remain excluded; disabled practice hands provide context.
    if (hand === "left" || hand === "right") collect(n, false);
  }
  // The duet takes what is left of the same budget, one shape per outline,
  // and only where it falls on the student's keys.
  const duetNotes: Note[] = [];
  for (const n of duet) {
    if (rendered.size >= MAX_VISIBLE_NOTES) break;
    if (
      !geometry.has(n.pitch) ||
      n.end < position ||
      n.start > position + seconds
    )
      continue;
    const shape = `duet:${n.pitch}:${n.start}:${n.end}`;
    if (rendered.has(shape)) continue;
    rendered.add(shape);
    duetNotes.push(n);
  }
  c.save();
  c.beginPath();
  c.rect(0, 0, width, fall);
  c.clip();
  // Avoid thousands of blur operations on densely overlapping notes.
  const noteShadows = activeNotes.length + dimmedNotes.length <= 256;
  const noteRects: [number, number, number, number][] = [];
  const drawNote = (n: Note, active: boolean) => {
    const k = geometry.get(n.pitch)!;
    const hand = hands.get(n.track);
    const color = waterfall
      ? hand === "left"
        ? darkHands.left
        : darkHands.right
      : hand === "left"
        ? leftColor
        : rightColor;
    const h = Math.max(8, (n.end - n.start) * px - (waterfall ? 2 : 0)),
      y = fall - (n.start - position) * px - h,
      inset = waterfall ? Math.min(k.width * width * 0.115, 9) : 2,
      x = k.x * width + inset,
      w = Math.max(3, k.width * width - inset * 2);
    const missed = active && practice.missed.has(n.id);
    c.fillStyle = missed ? "#d79883" : color;
    if (waterfall && !missed && noteShadows) {
      const gloss = c.createLinearGradient(x, 0, x + w, 0);
      gloss.addColorStop(0, color + "be");
      gloss.addColorStop(0.28, color);
      gloss.addColorStop(0.76, color);
      gloss.addColorStop(1, color + "cc");
      c.fillStyle = gloss;
    }
    const alpha = active ? (practice.hit.has(n.id) ? 0.55 : 1) : 0.5;
    c.globalAlpha = alpha;
    c.shadowColor = noteShadows
      ? waterfall
        ? color + "9c"
        : "#3d30551c"
      : "transparent";
    c.shadowBlur = noteShadows ? 3 * dpr : 0;
    c.shadowOffsetX = 0;
    c.shadowOffsetY = noteShadows ? 1.5 * dpr : 0;
    c.beginPath();
    c.roundRect(x, y, w, h, 4);
    c.fill();
    c.shadowColor = "transparent";
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    c.strokeStyle = waterfall
      ? "#ffffff70"
      : missed
        ? "#b57964"
        : hand === "left"
          ? "#548c80"
          : "#8f73b3";
    c.lineWidth = 1;
    c.stroke();
    if (active && expected?.ids.has(n.id)) {
      c.strokeStyle = waterfall ? "#ffedac" : palette.accent;
      c.lineWidth = 2;
      c.stroke();
    }
    if (active) c.globalAlpha = 1;
    noteRects.push([x, y, w, h]);
    const finger = suggestedFinger(n, hand ?? "off");
    const top = Math.max(0, y);
    const bottom = Math.min(fall, y + h);
    const visibleHeight = bottom - top;
    const centerX = x + w / 2;
    const centerY = (top + bottom) / 2;
    if ((names || finger) && visibleHeight >= 7) {
      c.fillStyle = "#262232";
      c.textAlign = "center";
      if (w > 18) {
        const maxWidth = w - 6;
        const pitchLabel = names
          ? noteLabel(c, noteName(n.pitch), 12, 400)
          : null;
        const fingerLabel = finger
          ? noteLabel(c, String(finger), 13, 700)
          : null;
        const stackHeight =
          (pitchLabel?.height ?? 0) + (fingerLabel?.height ?? 0) + 4;
        if (
          pitchLabel &&
          fingerLabel &&
          visibleHeight >= 32 &&
          pitchLabel.width <= maxWidth &&
          fingerLabel.width <= maxWidth &&
          stackHeight <= visibleHeight - 6
        ) {
          let inkTop = centerY - stackHeight / 2;
          for (const label of [pitchLabel, fingerLabel]) {
            c.font = label.font;
            c.fillText(label.text, centerX, inkTop + label.ascent);
            inkTop += label.height + 4;
          }
        } else {
          // Finger position takes priority when a short note cannot fit both.
          const text = finger ? String(finger) : noteName(n.pitch),
            base = finger ? 13 : 12,
            weight = finger ? 700 : 400;
          const size = Math.min(
            Math.max(MIN_LABEL, Math.min(base, visibleHeight - 2)),
            fittedSize(c, text, base, weight, maxWidth),
          );
          if (size >= MIN_LABEL) {
            const label = noteLabel(c, text, size, weight);
            c.fillText(
              label.text,
              centerX,
              centerY + (label.ascent - label.descent) / 2,
            );
          }
        }
      } else if (finger) {
        // Narrow bars (tablet and phone widths) show only the finger number,
        // shrunk to fit the bar but never below a legible size.
        const digit = String(finger);
        const full = noteLabel(c, digit, 13, 700);
        const size = Math.min(
          13,
          visibleHeight - 2,
          (13 * (w - 2)) / full.width,
        );
        if (size >= MIN_NARROW_LABEL) {
          const label = noteLabel(c, digit, size, 700);
          c.fillText(
            digit,
            centerX,
            centerY + (label.ascent - label.descent) / 2,
          );
        }
      }
    }
    c.globalAlpha = 1;
  };
  // The duet goes behind both hands: it is heard, never played or scored.
  c.fillStyle = duetColor;
  c.globalAlpha = DUET_ALPHA;
  for (const n of duetNotes) {
    const k = geometry.get(n.pitch)!;
    const h = Math.max(8, (n.end - n.start) * px);
    c.beginPath();
    c.roundRect(
      k.x * width + 2,
      fall - (n.start - position) * px - h,
      Math.max(3, k.width * width - 4),
      h,
      4,
    );
    c.fill();
  }
  c.globalAlpha = 1;
  // Context goes behind the selected hand, including at shared-pitch onsets.
  for (const note of dimmedNotes) drawNote(note, false);
  for (const note of activeNotes) drawNote(note, true);
  // Bar labels follow the notes so they can move clear of them: the left edge,
  // else the right edge, else the left edge on a backing chip.
  for (const { text, y } of beatLabels) {
    const label = noteLabel(c, text, 12, 400);
    const top = y - label.ascent - 2,
      bottom = y + label.descent + 2;
    const clear = (left: number) =>
      !noteRects.some(
        ([nx, ny, nw, nh]) =>
          nx < left + label.width + 3 &&
          nx + nw > left - 3 &&
          ny < bottom &&
          ny + nh > top,
      );
    const right = width - 7 - label.width;
    const left = clear(7) ? 7 : clear(right) ? right : undefined;
    if (left === undefined) {
      c.fillStyle = waterfall ? "#101628" : "#eeedf5";
      c.globalAlpha = 0.9;
      c.beginPath();
      c.roundRect(4, top, label.width + 6, bottom - top, 4);
      c.fill();
      c.globalAlpha = 1;
    }
    c.fillStyle = waterfall ? "#b6c4de" : labelColor;
    c.textAlign = "left";
    c.fillText(text, left ?? 7, y);
  }
  c.restore();
  const paints = keyboardColors(
    c,
    fall,
    dpr,
    waterfall ? layout : undefined,
    keyHeight,
  );
  const labelScale = keysOnly
    ? Math.min(1.5, Math.sqrt(keyHeight / KEYBOARD_HEIGHT))
    : 1;
  const recent = practice.feedback?.at(-1);
  const lights = keyLights(
    listening,
    expected?.targets,
    hands,
    input.down,
    position,
    recent?.kind === "wrong" ? recent.pitch : undefined,
  );
  const enhanced = waterfall?.paintKeys?.({ geometry: layout, lights });
  if (!enhanced) {
    c.fillStyle = waterfall ? "#090f20" : "#24252c";
    c.fillRect(0, fall, width, height - fall);
  }
  const drawKey = (k: ReturnType<typeof keyLayout>[number]) => {
    const x = k.x * width,
      w = k.width * width,
      h = k.black
        ? waterfall
          ? layout.blackHeight
          : blackKeyHeight(keyHeight)
        : keyHeight;
    const heard = listening.get(k.pitch);
    const target = expected?.targets.get(k.pitch);
    const hand = hands.get((heard || target)?.track ?? -1);
    const color = waterfall
      ? hand === "left"
        ? darkHands.left
        : darkHands.right
      : hand === "left"
        ? leftColor
        : rightColor;
    const textColor = hand === "left" ? leftText : rightText;
    const light = lights.get(k.pitch);
    if (!enhanced) {
      c.fillStyle =
        waterfall && light
          ? light.color
          : input.down.has(k.pitch)
            ? palette.accent
            : heard
              ? color
              : k.black
                ? paints.black
                : paints.white;
      if (k.black) {
        c.save();
        c.shadowColor = "#13172255";
        c.shadowBlur = 5;
        c.shadowOffsetY = 3;
        keyOutline(c, x, fall, w, h, 4);
        c.fill();
        c.restore();
        c.strokeStyle = "#0d1017";
        c.lineWidth = 1;
        keyOutline(c, x + 0.5, fall + 0.5, w - 1, h - 1, 3.5);
        c.stroke();
        c.fillStyle = "#00000026";
        keyOutline(c, x + 1, fall + h - 8, w - 2, 7, 3);
        c.fill();
        c.strokeStyle = "#ffffff2b";
        c.beginPath();
        c.moveTo(x + 2, fall + 2);
        c.lineTo(x + w - 2, fall + 2);
        c.stroke();
      } else {
        c.fillRect(x, fall, w, h);
        c.fillStyle = "#0000000b";
        c.fillRect(x + 1, fall + h - 6, w - 2, 5);
        c.strokeStyle = waterfall ? "#343949" : "#c6c5c0";
        c.lineWidth = 1;
        c.strokeRect(x + 0.5, fall + 0.5, w - 1, h - 1);
      }
    }
    if (target && !input.down.has(k.pitch)) {
      c.fillStyle = color;
      c.globalAlpha = waterfall ? 1 : 0.5;
      c.fillRect(x + 1, fall, w - 2, 8);
      c.globalAlpha = 1;
    }
    if (input.sounding.has(k.pitch) && !input.down.has(k.pitch)) {
      c.fillStyle = palette["left-hand"];
      c.beginPath();
      c.arc(x + w - 8, fall + h - 11, 3, 0, Math.PI * 2);
      c.fill();
    }
    if (waterfall?.hands && enhanced && !target) return;
    // White-key labels can sit on the illuminated finger in Wait mode.
    const labelInk =
      waterfall && (light || (waterfall.hands && enhanced && !k.black))
        ? "#17182e"
        : input.down.has(k.pitch) || k.black || heard
          ? "#fff"
          : textColor;
    const keyLabel = (text: string, y: number) => {
      const center = x + w / 2;
      // A raised black key can have both dark and glowing glass under its label.
      if (waterfall?.hands && enhanced && k.black) {
        c.save();
        c.lineJoin = "round";
        c.lineWidth = 2.5;
        c.strokeStyle = labelInk === "#fff" ? "#17182e" : "#fff";
        c.strokeText(text, center, y);
        c.restore();
      }
      c.fillStyle = labelInk;
      c.textAlign = "center";
      c.fillText(text, center, y);
    };
    const fingerNote = target || heard;
    const finger = fingerNote && suggestedFinger(fingerNote, hand ?? "off");
    if (finger && w > 18) {
      c.font = `700 ${Math.round(14 * labelScale)}px ${scoreFont}`;
      keyLabel(
        String(finger),
        fall +
          (k.black
            ? keysOnly
              ? (h * 48) / BLACK_KEY_HEIGHT
              : Math.min(48, h - 9)
            : h - (waterfall ? 9 : 15 * labelScale)),
      );
    }
    if (names && (fingerNote || input.down.has(k.pitch)) && w > 18) {
      const name = noteName(k.pitch),
        size = fittedSize(c, name, Math.round(12 * labelScale), 700, w - 4);
      if (size >= MIN_LABEL) {
        c.font = `700 ${size}px ${scoreFont}`;
        keyLabel(
          name,
          fall +
            (k.black
              ? keysOnly
                ? (h * 26) / BLACK_KEY_HEIGHT
                : 26
              : waterfall
                ? Math.max(h * 0.614 + 12, h - 35)
                : h - 35 * labelScale),
        );
      }
    } else if (!waterfall && !k.black && k.pitch % 12 === 0 && w > 12) {
      const name = noteName(k.pitch),
        size = fittedSize(c, name, Math.round(12 * labelScale), 400, w - 4);
      if (size >= MIN_LABEL) {
        c.fillStyle = input.down.has(k.pitch) ? "#fff" : labelColor;
        c.font = `${size}px ${scoreFont}`;
        c.textAlign = "center";
        c.fillText(name, x + w / 2, fall + h - 35 * labelScale);
      }
    }
  };
  keys.filter((k) => !k.black).forEach(drawKey);
  keys.filter((k) => k.black).forEach(drawKey);
  c.strokeStyle = waterfall ? "#7987aa" : palette.accent;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(0, fall);
  c.lineTo(width, fall);
  c.stroke();
  if (waterfall) {
    for (const [pitch, light] of lights) {
      const key = geometry.get(pitch);
      if (!key || !light.pressed) continue;
      const x = (key.x + key.width / 2) * width;
      const glow = c.createRadialGradient(x, fall, 0, x, fall, 32);
      glow.addColorStop(0, "#ffffffeb");
      glow.addColorStop(0.2, light.color + "aa");
      glow.addColorStop(1, light.color + "00");
      c.fillStyle = glow;
      c.fillRect(x - 32, fall - 32, 64, 64);
      if (!waterfall.reducedMotion) {
        c.fillStyle = "#ffffffb0";
        for (let i = 0; i < 10; i++) {
          const p = (position * 1.9 + i * 0.196) % 1;
          c.fillRect(
            x + Math.sin(i * 14.1) * p * 16,
            fall - p * (24 + 10 * Math.cos(i * 2)),
            1.6,
            1.6,
          );
        }
      }
    }
  }
}
