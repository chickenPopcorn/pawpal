import type { Song } from "../song";
import type { KeyboardFrame } from "../render";
import type { Assignments } from "./plan";

export function handProjection(
  whiteWidth: number,
  geometry: KeyboardFrame["geometry"],
): {
  top: number;
  bottom: number;
  shadowY(y: number): number;
};

export function scene(canvas: HTMLCanvasElement): {
  draw(
    song: Song,
    frame: KeyboardFrame,
    time: number,
    assignments: Assignments | null,
    listen: boolean,
    down: ReadonlySet<number>,
    preview?: readonly number[],
  ): boolean | undefined;
  dispose(): void;
  release(): void;
};
