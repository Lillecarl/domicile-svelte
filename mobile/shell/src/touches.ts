import { type DeskRect, type Point, offsetIn, pointerAt } from "@domicile-svelte/svelte";

type Finger = { readonly identifier: number; readonly clientX: number; readonly clientY: number };

/** Each finger down, from *layer*'s corner, by touch identifier.
 *
 * From all fingers down (`TouchEvent.touches`), not from the changed ones:
 * a touch whose start element was removed sends its touchend to the detached
 * node, which never reaches the window, so a circle kept by lift events alone
 * stays forever (fp4, after sliding the drawer down). */
export const fingers = (down: Iterable<Finger>, layer: DeskRect): ReadonlyMap<number, Point> =>
  new Map(Array.from(down, (finger) => [finger.identifier, offsetIn(layer, pointerAt(finger))]));
