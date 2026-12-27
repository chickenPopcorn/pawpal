import {
  Accidental,
  Articulation,
  Barline,
  Beam,
  Dot,
  Formatter,
  Fraction,
  Modifier,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTie,
  Tuplet,
  Voice,
  VexFlow,
} from "vexflow/core";
import { noteName, type Note, type Song } from "./song";
import {
  planMeasures,
  scoreLines,
  interpolate,
  LINE_HEIGHT as lineHeight,
  type Score,
  type Measure,
  type Point,
  type Staff,
} from "./scorePlan";

VexFlow.setFonts("Bravura", "Libre Baskerville");

export interface Ink {
  element: SVGElement;
  note: Note;
  hand: Staff;
}

function staffVoice(bar: Measure, hand: Staff) {
  const events = bar[hand],
    treble = hand === "right";
  const shift = treble ? (bar.octaveUp ? -12 : 0) : bar.octaveDown ? 12 : 0;
  const notes = events.map((event) => {
    const rest = !event.notes.length;
    const note = new StaveNote({
      alignCenter: rest && events.length === 1,
      clef: treble ? "treble" : "bass",
      autoStem: true,
      keys: rest
        ? [treble ? "b/4" : "d/3"]
        : event.notes.map((n) =>
            noteName(n.pitch + shift)
              .toLowerCase()
              .replace("♯", "#")
              .replace(/(-?\d+)$/, "/$1"),
          ),
      duration: event.duration + (rest ? "r" : ""),
      dots: event.dotted ? 1 : 0,
    });
    if (event.dotted) Dot.buildAndAttach([note], { all: true });
    if (event.notes.some((n) => n.staccato && !event.tied.includes(n)))
      note.addModifier(
        new Articulation("a.").setPosition(Modifier.Position.ABOVE),
        0,
      );
    return note;
  });
  const groups: Tuplet[] = [];

  for (const [i, event] of events.entries()) {
    if (event.triplet && Number.isInteger(event.offset))
      groups.push(new Tuplet(notes.slice(i, i + 3)));
  }
  const voice = new Voice({
    numBeats: bar.numerator,
    beatValue: bar.denominator,
  })
    .setMode(Voice.Mode.SOFT)
    .addTickables(notes);
  Accidental.applyAccidentals([voice], "C");
  const compound =
    bar.denominator === 8 && bar.numerator % 3 === 0 && bar.numerator > 3;
  const beams = Beam.generateBeams(notes, {
    groups: [new Fraction(compound ? 3 : 1, bar.denominator)],
  });
  return { voice, notes, events, beams, groups, hand };
}

/** One independent grand staff. VexFlow owns this SVG; React owns its host. */
function engrave(
  line: Measure[],
  width: number,
  total: number,
  bpm: number,
  score: Score,
) {
  const host = document.createElement("div");
  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(width, lineHeight);
  const ctx = renderer.getContext();
  const svg = host.querySelector("svg")!;
  svg.setAttribute("viewBox", `0 0 ${width} ${lineHeight}`);
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", String(lineHeight));

  svg.style.removeProperty("width");
  svg.style.removeProperty("height");
  const ink = "#1b1924";
  ctx.setFillStyle(ink).setStrokeStyle(ink);
  const targets = document.createElementNS("http://www.w3.org/2000/svg", "g");
  targets.setAttribute("opacity", "0");
  targets.setAttribute("pointer-events", "all");
  const heads: Ink[] = [];
  const columns = new Map<number, number>();
  const attacks = new Map<number, number>();
  const sum = line.reduce((a, b) => a + b.width, 0);
  const lastGlyph = new Map<Staff, { glyph: StaveNote; notes: Note[] }>();
  let x = 38;
  for (const [index, bar] of line.entries()) {
    const w = ((width - 130) * bar.width) / sum + (index === 0 ? 72 : 0);
    const staves = [new Stave(x, 24, w), new Stave(x, 140, w)];
    const previous = line[index - 1];
    const end = bar.number === total;
    for (const [i, stave] of staves.entries()) {
      if (!index) stave.addClef(i ? "bass" : "treble");
      if (
        !previous ||
        bar.numerator !== previous.numerator ||
        bar.denominator !== previous.denominator
      )
        stave.addTimeSignature(bar.numerator + "/" + bar.denominator);
      if (end) stave.setEndBarType(Barline.type.END);
    }
    const begin = Math.max(...staves.map((s) => s.getNoteStartX())) + 10;
    staves.forEach((stave) =>
      stave.setNoteStartX(begin).setContext(ctx).draw(),
    );
    const connect = (
      kind: "brace" | "singleLeft" | "singleRight" | "boldDoubleRight",
    ) =>
      new StaveConnector(staves[0], staves[1])
        .setType(kind)
        .setContext(ctx)
        .draw();
    if (!index) {
      connect("brace");
      connect("singleLeft");
    }
    connect(end ? "boldDoubleRight" : "singleRight");
    const parts = [staffVoice(bar, "right"), staffVoice(bar, "left")];
    const formatter = new Formatter();
    parts.forEach(({ voice }) => formatter.joinVoices([voice]));
    formatter.format(
      parts.map((p) => p.voice),
      w - (begin - x) - 22,
    );
    for (const [i, part] of parts.entries()) {
      part.voice.draw(ctx, staves[i]);
      for (const glyph of [...part.beams, ...part.groups])
        glyph.setContext(ctx).draw();
      part.notes.forEach((glyph, j) => {
        const event = part.events[j];
        const ys = glyph.getYs();
        if (ys.some((y) => y < 10 || y > lineHeight - 10))
          throw Error("Note outside staff area");
        const prior = lastGlyph.get(part.hand);
        if (event.tied.length) {
          const indices = event.tied.map((n) => event.notes.indexOf(n));
          new StaveTie({
            firstNote: prior?.glyph,
            lastNote: glyph,
            firstIndexes: prior
              ? event.tied.map((n) => prior.notes.indexOf(n))
              : indices,
            lastIndexes: indices,
          })
            .setContext(ctx)
            .draw();
        }
        // At a system break VexFlow draws the two halves independently.
        if (index === line.length - 1 && event.outgoing.length) {
          const indices = event.outgoing.map((n) => event.notes.indexOf(n));
          new StaveTie({
            firstNote: glyph,
            firstIndexes: indices,
            lastIndexes: indices,
          })
            .setContext(ctx)
            .draw();
        }
        lastGlyph.set(part.hand, { glyph, notes: event.notes });
        const at = bar.start + event.offset;
        if (event.notes.length || !columns.has(at))
          columns.set(at, glyph.getAbsoluteX() + 6);
        // Grid positions are for printing only. A rolled attack keeps its
        // original time for the cursor and each head remains a seek target.
        const newNotes = event.notes.filter((n) => !event.tied.includes(n));
        if (newNotes.length) {
          const start = Math.min(
            ...newNotes.map(
              (note) => score.clock.at(note.start) - score.leadInBeats,
            ),
          );
          attacks.set(at, Math.min(attacks.get(at) ?? Infinity, start));
        }
        const node = svg.querySelector<SVGGElement>(
          "#vf-" + glyph.getAttribute("id"),
        )!;
        node.dataset.scoreBeat = String(at);
        const noteheads = node.querySelectorAll<SVGGElement>(".vf-notehead");
        event.notes.forEach((note, k) => {
          const element = noteheads[k];
          if (!element) throw Error("Missing engraved note");
          // The font's SVG text box can span both staves. Use just the head
          // for exact note seeks, above VexFlow's stem and chord hit boxes.
          if (!event.tied.includes(note)) {
            const target = document.createElementNS(
              "http://www.w3.org/2000/svg",
              "rect",
            );
            target.dataset.noteId = note.id;
            target.setAttribute(
              "x",
              String(glyph.noteHeads[k].getAbsoluteX() - 2),
            );
            target.setAttribute("y", String(ys[k] - 7));
            target.setAttribute("width", "16");
            target.setAttribute("height", "14");
            targets.appendChild(target);
          }
          element.dataset.hand = part.hand;
          heads.push({ element, note, hand: part.hand });
        });
      });
    }
    const label = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "text",
    );
    label.setAttribute("x", String(x + 3));
    label.setAttribute("y", "30");
    label.setAttribute("class", "engraved-number");
    label.textContent = bar.number === 1 ? "♩ = " + bpm : String(bar.number);
    svg.appendChild(label);
    for (const marking of ["octaveUp", "octaveDown"] as const) {
      if (!bar[marking]) continue;
      const above = marking === "octaveUp";
      const starts = !previous?.[marking];
      const ends = !line[index + 1]?.[marking];
      if (starts) {
        const octave = label.cloneNode() as SVGTextElement;
        octave.setAttribute("x", String(begin - 5));
        octave.setAttribute("class", "engraved-octave");
        octave.setAttribute("y", above ? "30" : "272");
        octave.textContent = above ? "8va" : "8vb";
        svg.appendChild(octave);
      }
      const bracket = document.createElementNS(svg.namespaceURI, "path");
      bracket.setAttribute(
        "d",
        `M ${starts ? begin + 29 : x} ${above ? 24 : 268} H ${x + w - 1}${ends ? (above ? " v8" : " v-8") : ""}`,
      );
      bracket.setAttribute("stroke-dasharray", "5 3");
      bracket.setAttribute("fill", "none");
      svg.appendChild(bracket);
      if (above && !starts) label.setAttribute("y", "16");
    }
    x += w;
  }
  svg.appendChild(targets);
  const last = line[line.length - 1];
  columns.set(last.start + last.length, x);
  const points: Point[] = Array.from(columns, ([beat, x]) => ({
    beat: attacks.get(beat) ?? beat,
    x,
  })).sort((a, b) => a.beat - b.beat);
  return { svg, heads, points, width };
}

export function makePaper(score: Score, song: Song) {
  const measures = planMeasures(score, song);
  const bpm = Math.round(
    60 /
      (score.clock.time(score.leadInBeats + 1) -
        score.clock.time(score.leadInBeats)),
  );
  function layout(width: number) {
    return scoreLines(measures, width);
  }
  // Reuse the second system when it becomes the current one. Limit SVG storage
  // to the visible lines and their neighbors, even during long playback.
  const cache = new Map<Measure[], ReturnType<typeof engrave>>();
  function lineInk(line: Measure[], width: number) {
    let row = cache.get(line);
    if (!row || row.width !== width) {
      row = engrave(line, width, measures.length, bpm, score);
      if (cache.size >= 4) cache.delete(cache.keys().next().value!);
      cache.set(line, row);
    }
    return row;
  }
  function page(
    lines: Measure[][],
    first: number,
    count: number,
    width: number,
  ) {
    const visible = lines.slice(first, first + count);
    const w = Math.max(
      width,
      ...visible.map((line) =>
        line.length === 1 ? line[0].width + 120 : width,
      ),
    );
    const rows = visible.map((line) => lineInk(line, w));
    const height = rows.length * lineHeight;
    return {
      rows,
      width: w,
      height,
      cursor(beat: number) {
        const index = rows.length > 1 && beat >= rows[1].points[0].beat ? 1 : 0;
        return {
          x: interpolate(rows[index].points, "beat", beat),
          y: index * lineHeight,
        };
      },
      time(x: number, y: number) {
        const row =
          rows[
            Math.max(0, Math.min(rows.length - 1, Math.floor(y / lineHeight)))
          ];
        if (first === 0 && row === rows[0] && x < 70) return 0;
        return Math.min(
          song.duration,
          score.clock.time(interpolate(row.points, "x", x) + score.leadInBeats),
        );
      },
    };
  }
  return { layout, page };
}
