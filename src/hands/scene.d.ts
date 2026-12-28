import type { Song } from "../song";
export function scene(
  canvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  song: Song,
): {
  draw(
    t: number,
    selected: Set<string>,
    input: ReadonlySet<number>,
    names: boolean,
  ): void;
  dispose(): void;
  keyAt(x: number, y: number): number | undefined;
};
