/**
 * Screen brightness as a slider position, 0 to 100, and back. The eye sees
 * brightness roughly as its square root, so the slider moves along a square:
 * its low half covers the dim quarter of the backlight, where a step shows.
 */

/** The backlight level for a slider position: never 0, which is black. */
export const levelAt = (position: number, max: number): number =>
  Math.max(1, Math.round(max * (Math.min(100, Math.max(0, position)) / 100) ** 2));

/** The slider position for a backlight level. */
export const positionOf = (level: number, max: number): number =>
  max > 0 ? Math.round(Math.sqrt(Math.min(max, Math.max(0, level)) / max) * 100) : 0;
