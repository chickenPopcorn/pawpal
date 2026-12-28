import { memo, useMemo, useRef } from "react";
import type { Song } from "../song";
import { fastMoves, type FastMove } from "./moves";
import { studio } from "../session";

const stamp = (t: number) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
export const HandControls = memo(function HandControls({
  song,
  enabled,
  failed,
  onToggle,
  busy,
  playing,
  review,
  left,
  right,
}: {
  song: Song;
  enabled: boolean;
  failed: boolean;
  onToggle: () => void;
  busy: boolean;
  playing: boolean;
  review: { move: FastMove; position: number } | null;
  left: boolean;
  right: boolean;
}) {
  const selector = useRef<HTMLSelectElement>(null);
  const moves = useMemo(() => fastMoves(song), [song]);
  const options = moves.filter((m) => (m.hand === "left" ? left : right));
  return (
    <div
      className={"hand-controls" + (enabled ? " showing-hands" : "")}
      role="group"
      aria-label="Keyboard display"
    >
      <button
        type="button"
        className="combined-toggle"
        aria-pressed={enabled}
        title={
          failed
            ? "Try loading the 3D hand guide again"
            : "Show suggested fingering on the keyboard"
        }
        onClick={onToggle}
      >
        <svg
          viewBox="0 0 24 24"
          height="18"
          width="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5.5 12.8V5.9a1.75 1.75 0 0 1 3.5 0V11 3.8a1.75 1.75 0 0 1 3.5 0V11 5a1.75 1.75 0 0 1 3.5 0v6.6-4.1a1.75 1.75 0 0 1 3.5 0V15a7 7 0 0 1-7 7c-2.9 0-4.7-1.3-6.1-3.1l-4-5.1a1.85 1.85 0 0 1 2.8-2.4l2.1 2.3" />
        </svg>
        {failed ? "Retry 3D hands" : "3D hands"}
        <span className="hands-switch" aria-hidden="true" />
      </button>
      {failed ? (
        <span role="status" className="hand-hint">
          3D unavailable. Standard keyboard on.
        </span>
      ) : (
        <span className="hand-hint">
          {review
            ? playing
              ? "Repeating this move"
              : "Press Play to repeat"
            : enabled
              ? "Suggested fingering · 3 seconds ahead"
              : "5 seconds ahead"}
        </span>
      )}
      {review && (
        <span className="sr-only" role="status">
          Bar {review.move.bar}, {review.move.hand} hand.{" "}
          {playing ? "Repeating the move." : "Press Play to repeat the move."}
        </span>
      )}
      {enabled && options.length > 0 && (
        <div className="move-actions">
          <select
            ref={selector}
            aria-label="Review fast moves at 40% speed"
            value={
              review
                ? String(
                    options.findIndex(
                      (m) =>
                        m.hand === review.move.hand &&
                        m.time === review.move.time,
                    ),
                  )
                : ""
            }
            disabled={busy}
            title="Cue a short loop at 40% speed. Press Play to listen."
            onChange={(e) => {
              const move = options[Number(e.target.value)];
              if (move && e.target.value !== "") studio.reviewMove(move);
            }}
          >
            <option value="" disabled>
              Review fast moves
            </option>
            <optgroup label="Short loops at 40% speed">
              {options.map((m, i) => (
                <option key={i} value={i}>
                  Bar {m.bar} · {m.hand === "left" ? "Left" : "Right"} ·{" "}
                  {stamp(m.time)}
                </option>
              ))}
            </optgroup>
          </select>
          {review && (
            <button
              className="end-move"
              type="button"
              onClick={() => {
                studio.endMoveReview();
                selector.current?.focus();
              }}
              aria-label={
                "Back to " + stamp(review.position) + ", restore speed and loop"
              }
              title="Restore your speed, loop and position"
            >
              Back to {stamp(review.position)}
            </button>
          )}
        </div>
      )}
    </div>
  );
});
