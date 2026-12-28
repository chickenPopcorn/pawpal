import { memo } from "react";
import { SPEED_PERCENT } from "./engine";

const { min, max, step } = SPEED_PERCENT;
const speeds = Array.from(
  { length: (max - min) / step + 1 },
  (_, i) => min + i * step,
);

export const PlaybackSpeed = memo(function PlaybackSpeed({
  speed,
  onChange,
}: {
  speed: number;
  onChange: (speed: number) => void;
}) {
  const percent = Math.round(speed * 100);
  return (
    <div className="speed">
      <span>Speed</span>
      <button
        type="button"
        disabled={percent <= min}
        aria-label={`Decrease speed by ${step}%`}
        title={`Slower (−${step}%)`}
        onClick={() => onChange((percent - step) / 100)}
      >
        −
      </button>
      <select
        aria-label="Playback speed"
        value={percent}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      >
        {speeds.map((value) => (
          <option key={value} value={value}>
            {value}%
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={percent >= max}
        aria-label={`Increase speed by ${step}%`}
        title={`Faster (+${step}%)`}
        onClick={() => onChange((percent + step) / 100)}
      >
        +
      </button>
      <span className="sr-only" role="status">
        Speed {percent}%
      </span>
    </div>
  );
});
