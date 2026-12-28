import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { EngravedInk, useEngraving } from "./useEngraving";
import type { Mode } from "./engine";
import {
  noteName,
  suggestedFinger,
  type Finger,
  type Note,
  type Song,
} from "./song";
import {
  buildScore,
  isNotePlayed,
  pitchPosition,
  rhythmForBeats,
  SCORE_INSET,
  SCORE_MARGIN,
  SCORE_PREFIX,
  scoreSpacing,
  scoreTimeAtX,
  scoreViewport,
  type ScoreNote,
} from "./notation";

/** Line spacing for stacked chord labels, in SVG units (labels are 13). */
const LABEL_ROW = 14;

interface SheetTimelineProps {
  song: Song;
  position: number;
  mode: Mode;
  hit: ReadonlySet<string>;
  selectedNotes: Note[];
  from?: number;
  onSeek?: (seconds: number) => void;
  onScrubStart?: () => {
    preview: (time: number) => void;
    finish: (cancelled: boolean) => void;
  };
  /** Octaves from the written notes that the student plays: negative is lower. */
  octaves?: number;
}

type ScoreViewport = ReturnType<typeof scoreViewport>;

type StaffHand = "left" | "right";
interface DrawNote {
  score: ScoreNote;
  hand: StaffHand;
  x: number;
  stemX: number;
  labelX: number;
  y: number;
  up: boolean;
  accidental: string;
  finger?: Finger;
  label: string;
  labelY: number;
  accidentalX: number;
  beamY?: number;
  beamTo?: number;
  chord: boolean;
  staffTop: number;
}

/** Beam adjacent equal subdivisions within a beat, keeping rests and chords separate. */
function beamRuns(
  notes: DrawNote[],
  meter: ReturnType<typeof buildScore>["meter"],
) {
  for (const hand of ["right", "left"] as const) {
    let run: DrawNote[] = [];
    const flush = () => {
      if (run.length >= 2) {
        const up =
          run.reduce((sum, n) => sum + n.y, 0) / run.length >=
          (hand === "right" ? 84 : 192);
        const ys = run.map((n) => n.y);
        const beamY = up ? Math.min(...ys) - 30 : Math.max(...ys) + 30;
        for (const [i, n] of run.entries()) {
          n.up = up;
          n.stemX = n.x + (up ? 5.5 : -5.5);
          n.beamY = beamY;
          n.beamTo = run[i + 1] ? run[i + 1].x + (up ? 5.5 : -5.5) : undefined;
        }
      }
      run = [];
    };
    for (const n of notes) {
      if (n.hand !== hand) continue;
      const item = n.score;
      if (n.chord || !item.rhythm.flags) {
        flush();
        continue;
      }
      const prev = run.at(-1)?.score;
      const bar = meter.measureAt(item.measure);
      const group =
        bar.beatUnit *
        (bar.denominator === 8 && bar.numerator >= 6 && bar.numerator % 3 === 0
          ? 3
          : 1);
      if (
        prev &&
        (prev.measure !== item.measure ||
          prev.rhythm.flags !== item.rhythm.flags ||
          Math.floor((prev.offset + 1e-6) / group) !==
            Math.floor((item.offset + 1e-6) / group) ||
          Math.abs(item.offset - prev.offset - prev.duration) > 0.01)
      )
        flush();
      run.push(n);
    }
    flush();
  }
}

const NoteGlyph = memo(function NoteGlyph({
  item,
  enabled,
  played,
  past,
  active,
}: {
  item: DrawNote;
  enabled: boolean;
  played: boolean;
  past: boolean;
  active: boolean;
}) {
  const {
    score,
    hand,
    x,
    stemX,
    labelX,
    y,
    up,
    accidental,
    finger,
    label,
    labelY,
  } = item;
  const { note, rhythm } = score;
  const top = item.staffTop;
  const bottom = top + 40;
  const ledger: number[] = [];
  for (let line = top - 10; line >= y; line -= 10) ledger.push(line);
  for (let line = bottom + 10; line <= y; line += 10) ledger.push(line);
  const stemEnd = item.beamY ?? y + (up ? -30 : 30);
  const direction = up ? 1 : -1;
  return (
    <g
      className={`sheet-note sheet-note-${hand}${active ? " is-active" : ""}`}
      opacity={!enabled || played || past ? 0.5 : 1}
      data-note-id={note.id}
      data-played={played}
      data-past={past}
      data-enabled={enabled}
    >
      <title>{`${noteName(note.pitch)}${finger ? `, finger ${finger}` : ""}${played ? ", played" : past ? ", earlier in score" : ""}${!enabled ? ", hand hidden" : ""}`}</title>
      {active && (
        <ellipse className="sheet-note-halo" cx={x} cy={y} rx={13} ry={10} />
      )}
      {ledger.map((line) => (
        <line
          key={line}
          x1={x - 10}
          x2={x + 10}
          y1={line}
          y2={line}
          stroke="currentColor"
          strokeWidth={1}
        />
      ))}
      {accidental && (
        <text
          className="sheet-accidental"
          x={item.accidentalX}
          y={y}
          textAnchor="middle"
          fontSize={40}
        >
          {accidental === "♯" ? "\uE262" : "\uE261"}
        </text>
      )}
      <ellipse
        cx={x}
        cy={y}
        rx={rhythm.stem ? 6.4 : 7.5}
        ry={4.4}
        transform={`rotate(-18 ${x} ${y})`}
        fill={rhythm.filled ? "currentColor" : "var(--sheet-paper)"}
        stroke="currentColor"
        strokeWidth={rhythm.filled ? 1 : 1.7}
      />
      {rhythm.stem && (
        <line
          x1={stemX}
          x2={stemX}
          y1={y}
          y2={stemEnd}
          stroke="currentColor"
          strokeWidth={1.4}
        />
      )}
      {Array.from(
        { length: item.beamY === undefined ? rhythm.flags : 0 },
        (_, flag) => {
          const start = stemEnd + direction * flag * 6;
          return (
            <path
              key={flag}
              d={`M ${stemX} ${start} q ${direction * 13} ${direction * 6} ${direction * 7} ${direction * 18} q ${direction * 1} ${direction * -7} ${direction * -7} ${direction * -10}`}
              fill="currentColor"
            />
          );
        },
      )}
      {item.beamTo !== undefined &&
        Array.from({ length: rhythm.flags }, (_, level) => (
          <line
            key={level}
            className="sheet-beam"
            x1={stemX}
            x2={item.beamTo}
            y1={stemEnd + direction * level * 6}
            y2={stemEnd + direction * level * 6}
            stroke="currentColor"
            strokeWidth={4}
          />
        ))}
      {rhythm.dotted && (
        <circle
          cx={x + 12}
          cy={y % 10 === 4 ? y - 4 : y}
          r={2}
          fill="currentColor"
        />
      )}
      {note.staccato && (
        <circle cx={x} cy={y + (up ? 12 : -12)} r={1.7} fill="currentColor" />
      )}
      {label && (
        <text
          className="sheet-note-label"
          x={labelX - (finger ? 7 : 0)}
          y={labelY}
          textAnchor="middle"
        >
          {label}
        </text>
      )}
      {label && finger && (
        <text
          className="sheet-finger"
          x={labelX + 15}
          y={labelY}
          textAnchor="middle"
        >
          {finger}
        </text>
      )}
    </g>
  );
});

/** SMuFL time signature digits, which start at U+E080. */
const timeSignatureDigits = (value: number) =>
  String(value).replace(/\d/g, (digit) =>
    String.fromCodePoint(0xe080 + Number(digit)),
  );

function Rest({
  x,
  y,
  beats,
  wholeBar,
}: {
  x: number;
  y: number;
  beats: number;
  wholeBar: boolean;
}) {
  // A silent bar takes a whole rest in every meter, such as a full 3/4 bar.
  const rhythm = rhythmForBeats(wholeBar ? 4 : beats);
  return (
    <g
      className="sheet-rest"
      transform={`translate(${x} ${y})`}
      aria-label={`${beats}-beat rest`}
    >
      {rhythm.baseBeats >= 2 ? (
        <rect
          x={-6}
          y={rhythm.baseBeats >= 4 ? -10 : -5}
          width={12}
          height={5}
          fill="currentColor"
        />
      ) : rhythm.baseBeats >= 1 ? (
        <path
          d="M -3 -15 L 5 -6 L -1 1 L 4 7 Q -6 3 -2 13 Q -10 6 -4 2 L -7 -3 L 0 -9 Z"
          fill="currentColor"
        />
      ) : (
        <g stroke="currentColor" strokeWidth={1.8} fill="currentColor">
          <path d="M 5 -7 L -2 13" fill="none" />
          <circle cx={-1} cy={-7} r={3} />
          <path d="M -1 -7 Q 5 -2 5 -7" fill="none" />
        </g>
      )}
      {rhythm.dotted && <circle cx={11} cy={-2} r={1.8} fill="currentColor" />}
    </g>
  );
}

/** A compact moving score. Layout work is cached; playback only changes states. */
export function SheetTimeline({
  hidden,
  ...props
}: SheetTimelineProps & { hidden?: boolean }) {
  // Keep the learner's score/guide preference when the waterfall fills the stage.
  const [guide, setGuide] = useState(false);
  return hidden ? null : (
    <VisibleScore
      {...props}
      guide={guide}
      onToggleGuide={() => setGuide((v) => !v)}
    />
  );
}

function VisibleScore({
  guide,
  onToggleGuide,
  song,
  position,
  mode,
  hit,
  selectedNotes,
  from = 0,
  onSeek,
  onScrubStart,
  octaves = 0,
}: SheetTimelineProps & { guide: boolean; onToggleGuide: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const clipId = useId();
  const [size, setSize] = useState({ width: 960, height: 210 });
  const [frozen, setFrozen] = useState<ScoreViewport | null>(null);
  const [edge, setEdge] = useState<-1 | 0 | 1>(0);
  const gesture = useRef<{
    pointerId: number;
    viewport: ScoreViewport;
    startX: number;
    startY: number;
    tapTime?: number;
    scrub?: ReturnType<NonNullable<SheetTimelineProps["onScrubStart"]>>;
    moved: boolean;
  } | null>(null);
  useEffect(() => {
    setFrozen(null);
    setEdge(0);
    return () => {
      gesture.current?.scrub?.finish(true);
      gesture.current = null;
    };
  }, [song.id]);
  // Measure before the first frame shows, so the score never appears at the
  // placeholder size.
  useLayoutEffect(() => {
    const element = svg.current;
    if (!element) return;
    const resize = ({ width, height }: { width: number; height: number }) => {
      if (width <= 0 || height <= 0) return;
      setSize((previous) =>
        previous.width === width && previous.height === height
          ? previous
          : { width, height },
      );
    };
    resize(element.getBoundingClientRect());
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const score = useMemo(() => buildScore(song), [song]);
  const selected = useMemo(
    () => new Set(selectedNotes.map((note) => note.id)),
    [selectedNotes],
  );
  const beat = score.clock.at(position) - score.leadInBeats;
  const currentMeasure = Math.max(
    0,
    Math.min(score.measureCount - 1, score.meter.at(beat).measure),
  );
  const currentBar = score.meter.measureAt(currentMeasure);
  const { solo, page, failed, loading } = useEngraving(
    song,
    score,
    size,
    currentMeasure,
    guide,
  );
  // Dwell at either end to turn the page. A release after a turn keeps
  // the newly revealed position instead of seeking across the new row.
  useEffect(() => {
    if (!page || !edge) return;
    const time = edge > 0 ? page.end + 0.001 : page.start - 0.001;
    if (time < 0 || time > song.duration) return;
    const timer = window.setTimeout(() => {
      const drag = gesture.current;
      if (drag?.moved) (drag.scrub?.preview ?? onSeek)?.(time);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [page, edge, song.duration, onSeek]);
  const printed = !!page;
  // Keep the staff scale steady as notes enter and leave the viewport.
  const bounds = useMemo(() => {
    const hands = new Map(song.tracks.map((track) => [track.id, track.hand]));
    let minimum = 0;
    // Reserve lanes for labels beyond ledger lines, even where the hands cross.
    let rightLabel = 134,
      leftLabel = 242,
      bassTop = 172;
    for (const note of song.notes) {
      const hand = hands.get(note.track);
      if (hand !== "left" && hand !== "right") continue;
      const y = pitchPosition(note.pitch, hand).y;
      minimum = Math.min(minimum, y - 40);
      if (hand === "right") rightLabel = Math.max(rightLabel, y + 20);
      else {
        bassTop = Math.min(bassTop, y);
        leftLabel = Math.max(leftLabel, y + 20);
      }
    }
    const shift =
      10 *
      Math.ceil(Math.max(0, rightLabel + 2 * LABEL_ROW + 10 - bassTop) / 10);
    return {
      minimum,
      shift,
      rightLabel,
      leftLabel: leftLabel + shift,
      height: leftLabel + shift + 2 * LABEL_ROW + 6 - minimum,
    };
  }, [song]);
  const count = Math.max(1, Math.min(6, Math.floor(size.width / 280)));
  const width = (size.width * bounds.height) / size.height;
  const base = scoreViewport(
    0,
    score.measureCount,
    score.meter,
    count,
    width,
  ).measureWidth;
  const spacing = useMemo(
    () => scoreSpacing(score, song, base),
    [score, song, base],
  );
  const viewport =
    frozen ??
    scoreViewport(beat, score.measureCount, score.meter, count, width, spacing);
  const { viewWidth, first, last } = viewport;
  const axis = viewport.spacing ?? spacing;
  const barX = useCallback(
    (coordinate: number) => SCORE_PREFIX + axis.at(coordinate) - axis.at(first),
    [axis, first],
  );
  const noteX = useCallback(
    (measure: number, offset: number) =>
      barX(measure + offset / score.meter.measureAt(measure).length) +
      SCORE_INSET,
    [barX, score],
  );
  const layout = useMemo(() => {
    const hands = new Map(song.tracks.map((track) => [track.id, track.hand]));
    const drawn: DrawNote[] = [];
    const rests: {
      x: number;
      y: number;
      beats: number;
      wholeBar: boolean;
      key: string;
    }[] = [];
    let condensed = false;
    if (printed) return { notes: drawn, rests, condensed };
    // Reserve a fair share only when the actual viewport exceeds the SVG budget.
    let total = 0;
    for (let m = first; m < last; m++)
      total += Math.min(80, score.measures.get(m)?.length ?? 0);

    for (let measure = first; measure < last; measure++) {
      const barLength = score.meter.measureAt(measure).length;
      const bar = (score.measures.get(measure) || []).filter((item) => {
        const hand = hands.get(item.note.track);
        return hand === "left" || hand === "right";
      });
      // Bound even a malicious/dense MIDI with thousands of notes on one beat.
      const limit = total <= 240 ? 80 : Math.floor(240 / (last - first));
      condensed ||= bar.length > limit;
      const visible =
        bar.length <= limit
          ? bar
          : Array.from(
              { length: limit },
              (_, i) => bar[Math.floor((i * bar.length) / limit)],
            );
      const accidentalState = new Map<string, boolean>();
      const columns = new Map<string, number[]>();
      const chordRows = new Map<string, number>();
      const chords = new Map<
        string,
        { sum: number; count: number; previousY?: number; displaced?: boolean }
      >();
      for (const item of visible) {
        const hand = hands.get(item.note.track) as StaffHand;
        const key = `${hand}:${item.offset.toFixed(4)}`;
        const chord = chords.get(key) || { sum: 0, count: 0 };
        chord.sum += pitchPosition(item.note.pitch, hand).y;
        chord.count++;
        chords.set(key, chord);
      }
      for (const item of visible) {
        const hand = hands.get(item.note.track) as StaffHand;
        const pitch = pitchPosition(item.note.pitch, hand);
        const accidentalKey = `${hand}:${pitch.step}`;
        const oldSharp = accidentalState.get(accidentalKey) || false;
        const accidental =
          pitch.sharp === oldSharp ? "" : pitch.sharp ? "♯" : "♮";
        accidentalState.set(accidentalKey, pitch.sharp);
        const chordKey = `${hand}:${item.offset.toFixed(4)}`;
        const chord = chords.get(chordKey)!;
        const up = chord.sum / chord.count >= (hand === "right" ? 84 : 192);
        const distance = Math.abs(pitch.y - (chord.previousY ?? Infinity));
        const displaced =
          distance > 0 && distance <= 5.01 ? !chord.displaced : false;
        chord.previousY = pitch.y;
        chord.displaced = displaced;
        const x = noteX(measure, item.offset);
        const index = chordRows.get(chordKey) || 0;
        chordRows.set(chordKey, index + 1);
        // Notes arrive low to high; stack labels high to low like the staff.
        const row = chord.count - 1 - index;
        const finger = suggestedFinger(item.note, hand);
        const occupied = columns.get(chordKey) ?? [];
        let column = 0;
        if (accidental) {
          while (
            occupied[column] !== undefined &&
            Math.abs(occupied[column] - pitch.y) < 30
          )
            column++;
          occupied[column] = pitch.y;
          columns.set(chordKey, occupied);
        }
        drawn.push({
          staffTop: hand === "right" ? 64 : 172 + bounds.shift,
          chord: chord.count > 1,
          accidentalX: x - 17 - column * 13 - (chord.count > 1 && !up ? 11 : 0),
          score: item,
          hand,
          x: x + (displaced ? (up ? 11 : -11) : 0),
          stemX: x + (up ? 5.5 : -5.5),
          labelX: x,
          y: pitch.y,
          up,
          accidental,
          finger,
          label: row < 3 ? noteName(item.note.pitch) : "",
          labelY:
            (hand === "right" ? bounds.rightLabel : bounds.leftLabel) +
            row * LABEL_ROW,
        });
      }
      // Lessons retain printed values, including rests and articulation.
      // Performance MIDI does not supply reliable rest notation.
      if (song.lesson) {
        for (const hand of ["right", "left"] as const) {
          const intervals = bar
            .filter((item) => hands.get(item.note.track) === hand)
            .map((item) => [
              item.offset,
              Math.min(barLength, item.offset + item.duration),
            ])
            .sort((a, b) => a[0] - b[0]);
          const gaps: [number, number][] = [];
          let end = 0;
          for (const interval of intervals) {
            if (interval[0] > end + 0.01) gaps.push([end, interval[0] - end]);
            end = Math.max(end, interval[1]);
          }
          if (end < barLength - 0.01) gaps.push([end, barLength - end]);
          for (const [start, beats] of gaps) {
            rests.push({
              x:
                beats === barLength
                  ? barX(measure + 0.5)
                  : noteX(measure, start),
              y: hand === "right" ? 84 : 192 + bounds.shift,
              beats,
              wholeBar: beats === barLength,
              key: `${measure}-${hand}-${start}`,
            });
          }
        }
      }
    }
    beamRuns(drawn, score.meter);
    for (const n of drawn)
      if (n.hand === "left") {
        n.y += bounds.shift;
        if (n.beamY !== undefined) n.beamY += bounds.shift;
      }
    return {
      notes: drawn,
      rests,
      condensed,
    };
  }, [score, first, last, noteX, barX, song, bounds, printed]);

  const { shift } = bounds;
  const beatInMeasure = Math.max(0, beat - currentBar.start);
  const marker = Math.max(
    SCORE_PREFIX,
    Math.min(
      viewWidth - SCORE_MARGIN,
      noteX(currentMeasure, Math.min(currentBar.length, beatInMeasure)) -
        viewport.offset,
    ),
  );
  const countIn = beat < -0.001;
  const bars = Array.from(
    { length: viewport.last - viewport.first },
    (_, index) => viewport.first + index,
  );
  const localX = (event: PointerEvent<SVGSVGElement>) => {
    const element = event.currentTarget;
    const matrix = element.getScreenCTM();
    if (!matrix) return;
    const point = element.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(matrix.inverse()).x;
  };
  const timeAt = (x: number, axis: ScoreViewport) => {
    if (page) {
      // Leave page turns to the dwell timer, including at the last barline.
      const end = page.end === song.duration ? page.end : page.end - 0.001;
      return Math.max(page.start, Math.min(end, page.time(x)));
    }
    if (axis.first === 0 && x <= SCORE_PREFIX) return 0;
    return scoreTimeAtX(
      x,
      { ...axis, meter: score.meter },
      score.clock,
      score.leadInBeats,
      song.duration,
    );
  };
  const pointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!onSeek || event.button !== 0 || gesture.current) return;
    const x = localX(event);
    if (x === undefined) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const target = event.target as Element;
    const noteId = target
      .closest?.("[data-note-id]")
      ?.getAttribute("data-note-id");
    const note = noteId && song.notes.find((n) => n.id === noteId);
    const grip = target.matches(
      ".playhead-grip, .sheet-playhead, .sheet-playhead-tip",
    );
    gesture.current = {
      pointerId: event.pointerId,
      viewport,
      startX: event.clientX,
      startY: event.clientY,
      tapTime: grip
        ? undefined
        : note
          ? Math.max(0, Math.min(song.duration, note.start))
          : timeAt(x, viewport),
      moved: false,
    };
    setFrozen(viewport);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.preventDefault();
    const x = localX(event);
    if (x === undefined) return;
    if (!current.moved) {
      if (
        Math.hypot(
          event.clientX - current.startX,
          event.clientY - current.startY,
        ) <= 3
      )
        return;
      current.moved = true;
      current.scrub = onScrubStart?.();
    }
    const side = page ? (x <= 32 ? -1 : x >= page.width - 32 ? 1 : 0) : 0;
    // Ignore pointer jitter at the edge after a row has turned.
    if (side && side === edge) return;
    setEdge(side);
    (current.scrub?.preview ?? onSeek)?.(timeAt(x, current.viewport));
  };
  const finishPointer = (
    event: PointerEvent<SVGSVGElement>,
    cancelled = false,
  ) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!cancelled && !current.moved && current.tapTime !== undefined)
      onSeek?.(current.tapTime);
    current.scrub?.finish(cancelled);
    gesture.current = null;
    setFrozen(null);
    setEdge(0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const seekKeyboard = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!onSeek) return;
    let time: number;
    if (event.key === "Home") time = 0;
    else if (event.key === "End") time = song.duration;
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      const next = event.shiftKey
        ? score.meter.beatAt(score.meter.coordinate(beat) + 1)
        : beat + currentBar.beatUnit;
      time = score.clock.time(next + score.leadInBeats);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      const previous = event.shiftKey
        ? score.meter.beatAt(score.meter.coordinate(beat) - 1)
        : beat - currentBar.beatUnit;
      time = score.clock.time(previous + score.leadInBeats);
    } else return;
    event.preventDefault();
    event.stopPropagation();
    onSeek(Math.max(0, Math.min(song.duration, time)));
  };
  return (
    <section
      className={page ? "sheet-timeline engraved" : "sheet-timeline"}
      aria-label="Sheet music timeline"
    >
      <div className="sheet-timeline-header">
        <strong>Sheet music</strong>
        {solo && (
          <button
            className="score-mode"
            type="button"
            disabled={failed || loading}
            title={
              failed
                ? "Engraving unavailable. Showing the labeled guide."
                : "Switch between the engraved score and the labeled guide"
            }
            onClick={onToggleGuide}
          >
            {loading
              ? "Loading score…"
              : failed
                ? "Guide only"
                : page
                  ? "Show guide"
                  : "Show score"}
          </button>
        )}
        <span className="sheet-timeline-progress">
          {countIn
            ? "Count in"
            : `Bar ${currentMeasure + 1} of ${score.measureCount} · Beat ${Math.min(currentBar.numerator, Math.floor(beatInMeasure / currentBar.beatUnit) + 1)}`}
        </span>
        <span className="sheet-timeline-legend">
          {page ? (
            "Drag to seek · Hold at either edge to change rows"
          ) : (
            <>{onSeek && "Click or drag to seek · "}Played notes fade to 50%</>
          )}
        </span>
      </div>
      <svg
        ref={svg}
        className={`sheet-timeline-svg${onSeek ? " is-seekable" : ""}${frozen ? " is-seeking" : ""}`}
        viewBox={
          page
            ? `0 0 ${page.width} ${page.height}`
            : `0 ${bounds.minimum} ${viewWidth} ${bounds.height}`
        }
        role={onSeek ? "slider" : "img"}
        tabIndex={onSeek ? 0 : undefined}
        aria-label={
          onSeek
            ? "Song position on sheet music"
            : `Piano score, bars ${viewport.first + 1} to ${viewport.last}. Played and past notes fade to half opacity.`
        }
        aria-valuemin={onSeek ? 0 : undefined}
        aria-valuemax={onSeek ? song.duration : undefined}
        aria-valuenow={onSeek ? position : undefined}
        aria-valuetext={
          onSeek
            ? `${position.toFixed(1)} seconds, bar ${currentMeasure + 1} of ${score.measureCount}`
            : undefined
        }
        aria-orientation={onSeek ? "horizontal" : undefined}
        style={onSeek ? { touchAction: "none" } : undefined}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={(event) => finishPointer(event)}
        onPointerCancel={(event) => finishPointer(event, true)}
        onLostPointerCapture={(event) => finishPointer(event, true)}
        onKeyDown={seekKeyboard}
      >
        {page ? (
          <EngravedInk
            page={page}
            beat={beat}
            position={position}
            selected={selected}
            mode={mode}
            hit={hit}
            from={from}
          />
        ) : (
          <>
            <defs>
              <clipPath id={clipId}>
                <rect
                  x={SCORE_PREFIX}
                  y={bounds.minimum}
                  width={viewWidth - SCORE_PREFIX - SCORE_MARGIN}
                  height={bounds.height}
                />
              </clipPath>
            </defs>
            <g className="sheet-staff-line" fill="none">
              {[
                64,
                74,
                84,
                94,
                104,
                ...[172, 182, 192, 202, 212].map((y) => y + shift),
              ].map((y) => (
                <line
                  key={y}
                  x1={30}
                  x2={viewWidth - SCORE_MARGIN}
                  y1={y}
                  y2={y}
                />
              ))}
              <path
                transform={`translate(0 64) scale(1 ${1 + shift / 148}) translate(0 -64)`}
                d="M 27 64 Q 17 74 23 108 Q 27 132 18 138 Q 27 144 23 168 Q 17 202 27 212"
              />
            </g>
            <text className="sheet-clef" x={36} y={94} fontSize={40}>
              {"\uE050"}
            </text>
            <text className="sheet-clef" x={36} y={182 + shift} fontSize={40}>
              {"\uE062"}
            </text>
            {octaves !== 0 && (
              // The book writes the student part as usual and asks for it higher
              // or lower.
              <g className="sheet-octave" aria-hidden="true">
                {[56, 230 + shift].map((y) => (
                  <text key={y} x={30} y={y}>
                    {`${Math.abs(octaves) > 1 ? "15m" : "8v"}${octaves > 0 ? "a" : "b"}`}
                  </text>
                ))}
              </g>
            )}
            <g
              className="sheet-time-signature"
              textAnchor="middle"
              fontSize={40}
            >
              {[74, 182 + shift].map((top) => (
                <g key={top}>
                  <text x={74} y={top}>
                    {timeSignatureDigits(currentBar.numerator)}
                  </text>
                  <text x={74} y={top + 20}>
                    {timeSignatureDigits(currentBar.denominator)}
                  </text>
                </g>
              ))}
            </g>
            <g clipPath={`url(#${clipId})`}>
              <g
                className="sheet-score-motion"
                transform={`translate(${-viewport.offset} 0)`}
              >
                {bars.map((measure) => {
                  const left = barX(measure);
                  const bar = score.meter.measureAt(measure);
                  return (
                    <g key={measure}>
                      <text
                        className={`sheet-bar-number${measure === currentMeasure ? " is-current" : ""}`}
                        x={left + 13}
                        y={33}
                      >
                        {measure + 1}
                      </text>
                      <line
                        className="sheet-bar-line"
                        x1={barX(measure + 1)}
                        x2={barX(measure + 1)}
                        y1={64}
                        y2={212 + shift}
                      />
                      {Array.from(
                        {
                          length: Math.min(
                            16,
                            Math.ceil(bar.length / bar.beatUnit),
                          ),
                        },
                        (_, b) => (
                          <g key={b}>
                            <line
                              className="sheet-beat-tick"
                              x1={noteX(measure, b * bar.beatUnit)}
                              x2={noteX(measure, b * bar.beatUnit)}
                              y1={43}
                              y2={48}
                            />
                            <text
                              className="sheet-beat-number"
                              x={noteX(measure, b * bar.beatUnit)}
                              y={17}
                              textAnchor="middle"
                            >
                              {b + 1}
                            </text>
                          </g>
                        ),
                      )}
                    </g>
                  );
                })}
                {layout.rests.map((rest) => (
                  <Rest {...rest} key={rest.key} />
                ))}
                {layout.notes.map((item) => {
                  const enabled = selected.has(item.score.note.id);
                  const played =
                    enabled &&
                    isNotePlayed(item.score.note, mode, hit, position, from);
                  const past = position > item.score.note.start + 0.001;
                  const active =
                    enabled &&
                    !played &&
                    !past &&
                    position >= item.score.note.start - 0.002 &&
                    position < item.score.note.end;
                  return (
                    <NoteGlyph
                      key={item.score.note.id}
                      item={item}
                      enabled={enabled}
                      played={played}
                      past={past}
                      active={active}
                    />
                  );
                })}
              </g>
              <rect
                className="playhead-grip"
                x={marker - 12}
                y={28}
                width={24}
                height={24}
                fill="transparent"
              />
              <line
                className="sheet-playhead"
                x1={marker}
                x2={marker}
                y1={43}
                y2={222 + shift}
              />
              <path
                className="sheet-playhead-tip"
                d={`M ${marker - 4} 40 L ${marker + 4} 40 L ${marker} 46 Z`}
              />
            </g>
          </>
        )}
      </svg>
      {layout.condensed && (
        <span className="sheet-density-note">
          Dense passage · condensed preview
        </span>
      )}
    </section>
  );
}
