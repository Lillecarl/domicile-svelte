import type { ShotRect } from "@domicile-desktop/sdk/portal";
import { type DeskPoint, type DeskRect, type Point, offsetIn } from "@domicile-svelte/svelte/coords";

/** The frame pixel under `at` when the frame is drawn over `drawn`, kept on its edge when off it. */
export const framePoint = (at: DeskPoint, drawn: DeskRect, frame: { width: number; height: number }): Point => {
  const { x, y } = offsetIn(drawn, at);
  return { x: along(x, drawn.width, frame.width), y: along(y, drawn.height, frame.height) };
};

const along = (offset: number, drawn: number, pixels: number): number =>
  Math.min(pixels - 1, Math.max(0, Math.floor((offset / drawn) * pixels)));

/** The area a drag covers, both ends included. */
export const draggedArea = (from: Point, to: Point): ShotRect => ({
  x: Math.min(from.x, to.x),
  y: Math.min(from.y, to.y),
  width: Math.abs(to.x - from.x) + 1,
  height: Math.abs(to.y - from.y) + 1,
});
