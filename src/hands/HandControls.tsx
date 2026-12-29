import { memo } from "react";

export const HandControls = memo(function HandControls({
  enabled,
  failed,
  onToggle,
}: {
  enabled: boolean;
  failed: boolean;
  onToggle: () => void;
}) {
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
          {enabled
            ? "Suggested fingering · 3 seconds ahead"
            : "5 seconds ahead"}
        </span>
      )}
    </div>
  );
});
