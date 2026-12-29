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
  // Keep focus on the stepper at a limit. Losing focus would send a
  // repeated Space or Enter to the studio's playback shortcuts.
  const canSlow = percent > min;
  const canSpeedUp = percent < max;
  return (
    <div className="speed">
      <span>Speed</span>
      <button
        type="button"
        data-playback-control="slower"
        aria-disabled={!canSlow}
        aria-label={`Decrease speed by ${step}%`}
        title={`Slower (−${step}%)`}
        onClick={() => canSlow && onChange((percent - step) / 100)}
      >
        −
      </button>
      <select
        data-playback-control="speed"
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
        data-playback-control="faster"
        aria-disabled={!canSpeedUp}
        aria-label={`Increase speed by ${step}%`}
        title={`Faster (+${step}%)`}
        onClick={() => canSpeedUp && onChange((percent + step) / 100)}
      >
        +
      </button>
      <span className="sr-only" role="status">
        Speed {percent}%
      </span>
    </div>
  );
});
