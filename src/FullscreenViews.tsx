import { memo } from "react";

export type FocusView = "waterfall" | "score";
export const FullscreenViews = memo(function FullscreenViews({
  view,
  onChange,
}: {
  view: FocusView;
  onChange: (value: FocusView) => void;
}) {
  return (
    <div className="focus-views" role="radiogroup" aria-label="Fullscreen view">
      {(["waterfall", "score"] as const).map((value) => (
        <label key={value}>
          <input
            type="radio"
            name="fullscreen-view"
            checked={view === value}
            onChange={() => onChange(value)}
          />
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            stroke="currentColor"
            fill="none"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {value === "waterfall" ? (
              <path d="M4 4v5m5-2v6m6-10v6m5-2v5M2 16h20v5H2zM7 16v5m5-5v5m5-5v5" />
            ) : (
              <path d="M2 5h9M2 9h6M2 13h5M2 17h4M12 17V6l9-2v11M12 10l9-2m-9 9a3 2.4 0 1 1-6 0 3 2.4 0 1 1 6 0Zm9-2a3 2.4 0 1 1-6 0 3 2.4 0 1 1 6 0Z" />
            )}
          </svg>
          {value === "waterfall" ? "Waterfall" : "Sheet music"}
        </label>
      ))}
    </div>
  );
});

const time = (t: number) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");

export function FullscreenSeek({
  start,
  end,
  position,
  onSeek,
}: {
  start: number;
  end: number;
  position: number;
  onSeek: (seconds: number) => void;
}) {
  const current = Math.max(start, Math.min(position, end));
  const percent = (100 * (current - start)) / Math.max(0.001, end - start);
  return (
    <div className="focus-seek">
      <span>{time(current)}</span>
      <input
        type="range"
        min={start}
        max={end}
        step="any"
        aria-label="Playback position"
        aria-valuetext={time(current) + " of " + time(end)}
        value={current}
        onChange={(event) => onSeek(event.currentTarget.valueAsNumber)}
        style={{
          backgroundImage: `linear-gradient(to right, var(--action) ${percent}%, var(--edge) ${percent}%)`,
        }}
      />
      <span>{time(end)}</span>
    </div>
  );
}
