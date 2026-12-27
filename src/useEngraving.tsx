import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Song } from "./song";
import type { Mode } from "./engine";
import { isNotePlayed } from "./notation";
import { LINE_HEIGHT, type Score } from "./scorePlan";
import type { makePaper } from "./engrave";

type Paper = ReturnType<typeof makePaper>;
type Page = ReturnType<Paper["page"]>;

export function useEngraving(
  song: Song,
  score: Score,
  size: { width: number; height: number },
  measure: number,
  guide: boolean,
  dragging: boolean,
) {
  const solo =
    song.library?.book === "movies" || song.library?.book === "classical";
  const [prepared, setPrepared] = useState<{
    score: typeof score;
    paper?: Paper;
  }>();
  useEffect(() => {
    if (!solo) return;
    let current = true;
    const load = async () => {
      const [renderer] = await Promise.all([
        import("./engrave"),
        document.fonts.load("40px Bravura"),
        document.fonts.load('14px "Libre Baskerville"'),
      ]);
      if (current)
        setPrepared({ score, paper: renderer.makePaper(score, song) });
    };
    void load().catch(() => {
      if (current) setPrepared({ score });
    });
    return () => {
      current = false;
    };
  }, [solo, song, score]);
  const paper = solo && prepared?.score === score ? prepared.paper : undefined;
  const rows = size.height >= 370 && size.width >= 840 ? 2 : 1;
  const width = Math.max(
    440,
    Math.round((size.width * LINE_HEIGHT * rows) / size.height),
  );
  const lines = useMemo(() => paper?.layout(width), [paper, width]);
  const first = lines
    ? lines.findIndex((line) => line.at(-1)!.number > measure)
    : 0;
  const held = useRef<Page | undefined>(undefined);
  // Cache the entire displayed system between animation frames.
  const result = useMemo(() => {
    if (guide || !paper || !lines) return;
    try {
      return paper.page(
        lines,
        Math.max(0, Math.min(first, lines.length - rows)),
        rows,
        width,
      );
    } catch {
      return null;
    }
  }, [guide, paper, lines, first, rows, width]);
  useLayoutEffect(() => {
    if (!dragging) held.current = result ?? undefined;
  }, [result, dragging]);
  const page = dragging ? held.current : result;
  return {
    solo,
    page,
    loading: solo && prepared?.score !== score,
    failed: result === null || !!(solo && prepared?.score === score && !paper),
  };
}

export function EngravedInk({
  page,
  beat,
  position,
  selected,
  mode,
  hit,
  from,
}: {
  page: Page;
  beat: number;
  position: number;
  selected: Set<string>;
  mode: Mode;
  hit: ReadonlySet<string>;
  from: number;
}) {
  const host = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const root = host.current!;
    root.replaceChildren(
      ...page.rows.map((r, i) => {
        r.svg.setAttribute("y", String(i * LINE_HEIGHT));
        return r.svg;
      }),
    );
    return () => root.replaceChildren();
  }, [page]);
  useLayoutEffect(() => {
    for (const row of page.rows)
      for (const { element, note } of row.heads) {
        const enabled = selected.has(note.id);
        const played = isNotePlayed(note, mode, hit, position, from);
        const active =
          enabled &&
          !hit.has(note.id) &&
          position >= note.start - 0.002 &&
          position < note.end;
        element.classList.toggle("playing", active);
        element.classList.toggle("dimmed", !enabled || (!active && played));
      }
  });
  const { x, y } = page.cursor(beat);
  return (
    <>
      <rect
        x={x - 14}
        y={y + 38}
        width={32}
        height={210}
        fill="var(--accent)"
        opacity=".09"
        rx="5"
      />
      <g ref={host} className="engraved-ink" />
      <g pointerEvents="none" transform={`translate(${x - 14} ${y})`}>
        <line className="sheet-playhead" x1="0" x2="0" y1="38" y2="248" />
        <path className="sheet-playhead-tip" d="M -5 32 H 5 L 0 39 Z" />
      </g>
    </>
  );
}
