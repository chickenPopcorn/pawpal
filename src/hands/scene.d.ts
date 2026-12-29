import type { Song } from "../song";
import type { KeyboardFrame } from "../render";
import type { Assignments } from "./plan";

export function scene(canvas: HTMLCanvasElement): {
  draw(
    song: Song,
    frame: KeyboardFrame,
    time: number,
    assignments: Assignments | null,
    listen: boolean,
    down: ReadonlySet<number>,
  ): boolean | undefined;
  dispose(): void;
  release(): void;
};
