import { useEffect, useRef, useState } from "react";

export function usePianoFullscreen(onEnter: () => void) {
  const stage = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const native = useRef(false);
  const wanted = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const leave = async () => {
    wanted.current = false;
    if (document.fullscreenElement === stage.current) {
      try {
        await document.exitFullscreen();
      } catch {
        // Keep the exit control available if the browser is still fullscreen.
        if (document.fullscreenElement === stage.current) return;
      }
    }
    setExpanded(false);
  };
  const enter = async () => {
    const element = stage.current;
    if (!element) return;
    if (wanted.current || document.fullscreenElement === element) {
      onEnter();
      return;
    }
    previousFocus.current = document.activeElement as HTMLElement | null;
    wanted.current = true;
    setExpanded(true);
    // Start/unlock audio while the click still has transient user activation.
    onEnter();
    if (typeof element.requestFullscreen === "function") {
      try {
        await element.requestFullscreen();
        if (!wanted.current && document.fullscreenElement === element)
          await document.exitFullscreen();
      } catch {
        // The same stage fills the window when native fullscreen is unavailable.
      }
    }
  };
  useEffect(() => {
    const changed = () => {
      if (document.fullscreenElement === stage.current) {
        native.current = true;
        setExpanded(true);
      } else if (native.current) {
        native.current = false;
        wanted.current = false;
        setExpanded(false);
      }
    };
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  useEffect(() => {
    const element = stage.current;
    if (!expanded || !element) return;
    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const outside: { element: HTMLElement; inert: boolean }[] = [];
    for (
      let branch: HTMLElement = element;
      branch.parentElement;
      branch = branch.parentElement
    ) {
      for (const sibling of branch.parentElement.children) {
        if (sibling !== branch && sibling instanceof HTMLElement) {
          outside.push({ element: sibling, inert: sibling.inert });
          sibling.inert = true;
        }
      }
      if (branch.parentElement === document.body) break;
    }
    // Neutral focus keeps practice shortcuts available without hijacking Exit.
    element.focus({ preventScroll: true });
    // Enter can open the stage from the document body. Play and Speed move
    // between toolbar groups and remount, so remember their logical identity.
    let playbackFocus: string | undefined;
    const rememberPlaybackFocus = (event: FocusEvent) => {
      playbackFocus =
        event.target instanceof HTMLElement
          ? event.target.dataset.playbackControl
          : undefined;
    };
    element.addEventListener("focusin", rememberPlaybackFocus);
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Native popovers get the first Escape even when Tab moved focus to
        // another control. Let the browser dismiss its topmost open popover.
        if (element.querySelector("[popover]:popover-open")) return;
        event.preventDefault();
        void leave();
      } else if (event.key === "Tab") {
        // The view switch is a native radio group. Only its selected
        // option is a Tab stop, including when wrapping around the dialog.
        const controls = [
          ...element.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled):not([type="radio"]:not(:checked)), select:not(:disabled), [tabindex="0"]',
          ),
        ].filter((control) => control.getClientRects().length > 0);
        const first = controls[0],
          last = controls.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === element)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.removeEventListener("keydown", keyboard);
      document.body.style.overflow = priorOverflow;
      for (const item of outside) item.element.inert = item.inert;
      element.removeEventListener("focusin", rememberPlaybackFocus);
      const launcher = previousFocus.current;
      if (launcher?.isConnected && launcher !== document.body) launcher.focus();
      if (element.isConnected && document.activeElement === document.body) {
        const control =
          playbackFocus &&
          element.querySelector<HTMLElement>(
            `[data-playback-control="${playbackFocus}"]:not(:disabled)`,
          );
        // Fullscreen-only controls disappear. Return to the neutral stage
        // so the next Space pauses instead of activating the entry button.
        if (control) control.focus();
        else element.focus({ preventScroll: true });
      }
    };
  }, [expanded]);
  return { stage, expanded, enter, toggle: expanded ? leave : enter };
}
