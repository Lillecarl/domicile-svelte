/**
 * Display size: the screen's scale, which sizes everything on it at once, the
 * shell, pages and their browser bars alike. A larger scale is a larger UI.
 */

export const SMALLEST = 2;
export const LARGEST = 3.5;
export const STEP = 0.25;

/** The kept scale, or undefined for none kept or one out of range. */
export const readScale = (text: string | null): number | undefined => {
  const scale = Number(text);
  return text !== null && Number.isFinite(scale) && scale >= SMALLEST && scale <= LARGEST ? scale : undefined;
};

/**
 * A length measured on the screen in CSS pixels at scale `measuredAt`, such
 * as the camera notch's width, in CSS pixels at `scale`. Zero for either
 * leaves it as it is.
 */
export const atScale = (length: number, measuredAt: number, scale: number | undefined): number =>
  measuredAt > 0 && scale !== undefined && scale > 0 ? (length * measuredAt) / scale : length;
