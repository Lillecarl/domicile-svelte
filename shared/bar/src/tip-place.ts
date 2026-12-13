/** Between the element and its tip, and between the tip and the screen's edge. */
export const GAP = 4;

/**
 * Where a tip `width` wide starts: centred under the item that spans `left`
 * to `left + itemWidth`, and kept `GAP` inside a screen `areaWidth` wide.
 */
export const tipLeft = (left: number, itemWidth: number, width: number, areaWidth: number): number =>
  Math.max(GAP, Math.min(left + (itemWidth - width) / 2, areaWidth - width - GAP));
