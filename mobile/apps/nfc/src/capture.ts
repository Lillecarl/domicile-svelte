/** Which part of a camera frame a photo of the card keeps. */

export type Size = { width: number; height: number };
export type Box = { x: number; y: number; width: number; height: number };

/** An ID-1 card (ISO/IEC 7810): 85.60 by 53.98 mm, the size of ID cards and bank cards. */
export const CARD_ASPECT = 85.6 / 53.98;

/**
 * Measured on the Fairphone 4: FindCan gives the CAN of a card cropped to
 * 500 px wide as surely as at 1700, and a smaller photo crosses the bus as
 * fewer bytes.
 */
export const PHOTO_WIDTH = 1000;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * The frame's pixels under `box`, a box in a view that shows the frame
 * with `object-fit: cover`, grown by `margin` of its size on every side so
 * that a card held a little off the guide still fits.
 */
export const frameBox = (frame: Size, view: Size, box: Box, margin: number): Box => {
  const scale = Math.max(view.width / frame.width, view.height / frame.height);
  const left = (view.width - frame.width * scale) / 2;
  const top = (view.height - frame.height * scale) / 2;
  const x0 = clamp((box.x - box.width * margin - left) / scale, 0, frame.width);
  const y0 = clamp((box.y - box.height * margin - top) / scale, 0, frame.height);
  const x1 = clamp((box.x + box.width * (1 + margin) - left) / scale, 0, frame.width);
  const y1 = clamp((box.y + box.height * (1 + margin) - top) / scale, 0, frame.height);
  return { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
};

/** `size` scaled down to at most `most` wide; never up. */
export const fitWidth = (size: Size, most: number): Size =>
  size.width <= most ? size : { width: most, height: Math.round((size.height * most) / size.width) };
