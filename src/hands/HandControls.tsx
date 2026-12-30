import { memo, useLayoutEffect, useRef } from "react";

export const HandControls = memo(function HandControls({
  enabled,
  failed,
  onToggle,
  onRetry,
  seconds,
  unavailable,
  partial,
  correction,
}: {
  enabled: boolean;
  failed: boolean;
  onToggle: () => void;
  onRetry: () => void;
  seconds: number;
  unavailable?: string;
  partial?: boolean;
  correction?: string;
}) {
  const toggle = useRef<HTMLButtonElement>(null);
  const retryFocused = useRef(false);
  useLayoutEffect(() => {
    if (!failed && retryFocused.current) {
      retryFocused.current = false;
      toggle.current?.focus({ preventScroll: true });
    }
  }, [failed]);
  return (
    <div
      className={
        "hand-controls roll-caption" +
        (enabled ? " showing-hands" : "") +
        (correction ? " has-correction" : "")
      }
      role="group"
      aria-label="Keyboard display"
    >
      <button
        type="button"
        ref={toggle}
        className="combined-toggle"
        aria-pressed={enabled}
        aria-disabled={!!unavailable || failed}
        title={unavailable ?? "Show 3D hands and light the next fingers"}
        onClick={unavailable || failed ? undefined : onToggle}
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
        3D hands
        <span className="hands-switch" aria-hidden="true" />
      </button>
      <span role="status" className="hand-message">
        {correction ??
          (failed
            ? "3D unavailable"
            : (unavailable ?? (partial ? "Some fingering unavailable" : "")))}
      </span>
      {failed ? (
        <button
          type="button"
          onClick={onRetry}
          className="retry-piano"
          onFocus={() => {
            retryFocused.current = true;
          }}
          onBlur={() => {
            retryFocused.current = false;
          }}
        >
          Retry 3D piano
        </button>
      ) : (
        <span className="hand-hint">
          {enabled &&
            !partial &&
            !correction &&
            "Next fingers glow · Waterfall shows "}
          {seconds} seconds ahead
        </span>
      )}
    </div>
  );
});
