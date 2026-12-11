/** A rectangle in page pixels. */
export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/**
 * Where the login form goes: the leftmost display, as the desk's shell picks
 * its main screen, in page pixels. The page spans every display, so its own
 * middle falls between two monitors. Undefined while no display is listed:
 * then the whole page.
 */
export const formBoxOf = (displays: readonly Box[] | undefined): Box | undefined => {
  const [first] = [...(displays ?? [])].sort((a, b) => a.x - b.x || a.y - b.y);
  if (first === undefined || displays === undefined) {
    return undefined;
  }
  const left = Math.min(...displays.map(({ x }) => x));
  const top = Math.min(...displays.map(({ y }) => y));
  return { x: first.x - left, y: first.y - top, width: first.width, height: first.height };
};
