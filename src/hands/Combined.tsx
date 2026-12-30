import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { studio } from "../session";
import { watchCanvasRedraws } from "../canvasRedraw";
import type { Song } from "../song";
import { draw, pianoKeyAt } from "../render";
import { nextFingers } from "./preview";
import { assignments } from "./plan";
import { HandControls } from "./HandControls";
import type { scene } from "./scene";

/** Coalesce transport ticks, then commit the engraved score and hands together. */
export function subscribeFrame(listener: () => void) {
  let frame = 0;
  const stop = studio.subscribe(() => {
    if (!studio.playing) {
      cancelAnimationFrame(frame);
      frame = 0;
      listener();
    } else if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        listener();
      });
    }
  });
  return () => {
    cancelAnimationFrame(frame);
    stop();
  };
}

export function Combined({
  song,
  enabled,
  onToggle,
  seconds,
  correction,
}: {
  song: Song;
  enabled: boolean;
  onToggle: () => void;
  seconds: number;
  correction?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const background = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, number>());
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [poseError, setPoseError] = useState(false);
  const notes = studio.notes;
  const source = useMemo(() => assignments(song, notes), [song, notes]);
  const available = source.notes.length > 0;
  const show = enabled && available && !failed;
  const paint = useRef<(() => void) | null>(null);
  const activeSource = useRef<typeof source | null>(null);
  const renderer = useRef<ReturnType<typeof scene> | null>(null);
  const lookahead = useRef(seconds);
  const { input, practice, settings, position, transport, duetNotes } = studio;
  // A held Wait gate still ticks. Repaint only when the picture changes.
  useLayoutEffect(() => {
    lookahead.current = seconds;
    activeSource.current = show ? source : null;
    paint.current?.();
  }, [
    song,
    notes,
    position,
    input.down,
    input.down.size,
    input.sounding,
    input.sounding.size,
    practice,
    practice.hit.size,
    practice.missed.size,
    practice.gate,
    transport.speed,
    settings.mode,
    settings.names,
    duetNotes,
    transport.playing,
    show,
    source,
    seconds,
  ]);
  useLayoutEffect(() => {
    const held = pointers.current;
    return () => {
      for (const pitch of held.values()) studio.virtual(pitch, false);
      held.clear();
    };
  }, [song]);
  useLayoutEffect(() => {
    const element = canvas.current!,
      gl = background.current!,
      held = pointers.current;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let active = true;
    let ready = false;
    let broken = false;
    let frame = 0;
    const failure = () => {
      ready = false;
      broken = true;
      if (active) setFailed(true);
    };
    const renderFrame = () => {
      if (!active) return;
      const song = studio.song;
      if (renderer.current && !broken && !held.size) ready = true;
      const listen = studio.settings.mode === "listen";
      const time = studio.livePosition;
      let error = false;
      draw(element, {
        song,
        notes: studio.notes,
        position: time,
        input: studio.input,
        practice: studio.practice,
        names: studio.settings.names,
        waiting: studio.settings.mode === "wait" && studio.transport.playing,
        listen,
        duet: studio.duetNotes,
        waterfall: {
          seconds: lookahead.current,
          hands: !!activeSource.current,
          reducedMotion: !!motion?.matches,
          paintKeys: (frame) => {
            const current = renderer.current;
            if (!current || !ready) return false;
            try {
              const source = activeSource.current;
              const preview = source
                ? nextFingers(source, studio.practice, {
                    time,
                    scoreTime: studio.position,
                    mode: studio.settings.mode,
                    speed: studio.transport.speed,
                    playing: studio.transport.playing,
                    down: studio.input.down,
                    reducedMotion: !!motion?.matches,
                  })
                : undefined;
              error = !!current.draw(
                song,
                frame,
                time,
                source,
                listen,
                studio.input.down,
                preview,
              );
              return true;
            } catch {
              failure();
              return false;
            }
          },
        },
      });
      element.dataset.position = String(time);
      element.dataset.renderer = ready ? "webgl" : "canvas";
      setPoseError(error);
      // While the song moves, draw every screen frame from the audio clock.
      if (studio.transport.playing && !frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          renderFrame();
        });
    };
    // A store change during playback is picked up by the frame already queued.
    paint.current = () => {
      if (!frame || !studio.transport.playing) renderFrame();
    };
    const stop = watchCanvasRedraws(element, () => () => {}, renderFrame);
    const lost = (event: Event) => {
      event.preventDefault();
      failure();
      renderFrame();
    };
    gl.addEventListener("webglcontextlost", lost);
    motion?.addEventListener("change", renderFrame);
    // The Canvas piano remains playable even while this chunk is loading.
    void import("./scene")
      .then(({ scene }) => {
        if (!active) return;
        renderer.current = scene(gl);
        renderFrame();
        if (!broken) setFailed(false);
      })
      .catch(failure);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      paint.current = null;
      stop();
      motion?.removeEventListener("change", renderFrame);
      gl.removeEventListener("webglcontextlost", lost);
      const old = renderer.current;
      renderer.current = null;
      old?.dispose();
      // Changing songs reuses the same canvas. Only retire detached contexts.
      if (old)
        queueMicrotask(() => {
          if (!gl.isConnected) old.release();
        });
    };
  }, [retry]);
  function release(e: React.PointerEvent<HTMLCanvasElement>) {
    const pitch = pointers.current.get(e.pointerId);
    if (pitch === undefined) return;
    pointers.current.delete(e.pointerId);
    studio.virtual(pitch, false);
    if (!pointers.current.size && canvas.current?.dataset.renderer === "canvas")
      paint.current?.();
  }
  return (
    <>
      <HandControls
        enabled={show}
        failed={failed}
        onToggle={onToggle}
        seconds={seconds}
        onRetry={() => {
          setRetry((v) => v + 1);
        }}
        unavailable={
          !available
            ? notes.length
              ? "No fingering for this part"
              : "Select a hand to see fingering"
            : undefined
        }
        partial={show && (poseError || source.gaps.length > 0)}
        correction={correction}
      />
      <div className="piano combined-piano">
        <canvas key={retry} ref={background} aria-hidden="true" />
        <canvas
          ref={canvas}
          data-testid="waterfall"
          role="img"
          aria-label="Piano waterfall aligned to keyboard. Lavender: right hand. Teal: left hand. Use your MIDI piano, computer shortcuts, or the on-screen keyboard."
          onPointerDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pitch = pianoKeyAt(
              song,
              (e.clientX - rect.left) / rect.width,
              e.clientY - rect.top,
              rect.height,
              rect.width,
              show,
            );
            if (pitch === undefined) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, pitch);
            studio.virtual(pitch, true);
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
        />
      </div>
    </>
  );
}
