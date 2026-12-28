import { memo, useEffect, useState } from "react";

// The head script sets the initial preference before React or a saved studio
// snapshot can paint. Appearance is local to the device, across learners.
const key = "pawpal:appearance";
function preference(value: string | null | undefined) {
  return value === "light" || value === "dark" ? value : "system";
}

export const Appearance = memo(function Appearance() {
  const root = document.documentElement;
  const [choice, setChoice] = useState(() =>
    preference(root.dataset.appearance),
  );

  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      const theme =
        choice === "system" ? (system.matches ? "dark" : "light") : choice;
      root.dataset.appearance = choice;
      root.dataset.theme = theme;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute(
          "content",
          getComputedStyle(root).getPropertyValue("--night").trim(),
        );
    }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null)
        setChoice(preference(event.newValue));
    }
    apply();
    if (choice === "system") system.addEventListener("change", apply);
    window.addEventListener("storage", sync);
    return () => {
      system.removeEventListener("change", apply);
      window.removeEventListener("storage", sync);
    };
  }, [choice, root]);

  return (
    <div className="appearance">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {choice === "system" ? (
          <path d="M2 4h20v13H2zM12 17v4m-5 0h10" />
        ) : choice === "light" ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
          </>
        ) : (
          <path d="M21 14A9 9 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z" />
        )}
      </svg>
      <select
        aria-label="Appearance"
        title="Appearance"
        value={choice}
        onChange={(e) => {
          const next = preference(e.target.value);
          setChoice(next);
          try {
            localStorage.setItem(key, next);
          } catch {
            /* Still applies in this tab. */
          }
        }}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  );
});
