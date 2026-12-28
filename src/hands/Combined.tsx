import { useLayoutEffect, useRef } from "react";
import { studio } from "../session";
import { watchCanvasRedraws } from "../canvasRedraw";
import type { Song } from "../song";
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
  onFailure,
}: {
  song: Song;
  onFailure: () => void;
}) {
  const bottom = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof scene> | null>(null);
  const held = useRef(new Map<number, number>());
  const paint = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    paint.current?.();
  });
  useLayoutEffect(() => {
    const canvas = bottom.current!,
      overlay = top.current!,
      pointers = held.current;
    let active = true;
    let stop: (() => void) | undefined;
    const fail = () => {
      if (active) onFailure();
    };
    canvas.addEventListener("webglcontextlost", fail);
    void import("./scene")
      .then(({ scene }) => {
        if (!active) return;
        const instance = scene(canvas, overlay, song);
        renderer.current = instance;
        let prior: typeof studio.notes | undefined,
          selected = new Set<string>();
        const renderFrame = () => {
          if (!active || studio.song !== song) return;
          if (prior !== studio.notes) {
            prior = studio.notes;
            selected = new Set(prior.map((n) => n.id));
          }
          try {
            instance.draw(
              studio.position,
              selected,
              studio.input.down,
              studio.settings.names,
            );
            canvas.dataset.position = String(studio.position);
          } catch {
            fail();
          }
        };
        paint.current = renderFrame;
        stop = watchCanvasRedraws(canvas, () => () => {}, renderFrame);
      })
      .catch(fail);
    return () => {
      active = false;
      paint.current = null;
      stop?.();
      canvas.removeEventListener("webglcontextlost", fail);
      renderer.current?.dispose();
      renderer.current = null;
      for (const pitch of pointers.values()) studio.virtual(pitch, false);
      pointers.clear();
    };
  }, [song, onFailure]);
  function release(e: React.PointerEvent<HTMLCanvasElement>) {
    const pitch = held.current.get(e.pointerId);
    if (pitch === undefined) return;
    held.current.delete(e.pointerId);
    studio.virtual(pitch, false);
  }
  return (
    <div className="piano combined-piano">
      <canvas
        ref={bottom}
        role="img"
        aria-label="Combined hands. Teal left hand and lavender right hand."
        onPointerDown={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          const pitch = renderer.current?.keyAt(
            (e.clientX - b.left) / b.width,
            (e.clientY - b.top) / b.height,
          );
          if (pitch === undefined) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          held.current.set(e.pointerId, pitch);
          studio.virtual(pitch, true);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      />
      <canvas ref={top} aria-hidden="true" />
      <span className="hand-loading" role="status">
        Preparing 3D hands…
      </span>
    </div>
  );
}
