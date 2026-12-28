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

type Lifted = Event & { readonly touches: Iterable<Finger> };

/** Hear *target*'s touchend and touchcancel until none of *ids* is down.
 *
 * A touch's later events go to the element it started on, even after that
 * element leaves the page; then they never reach the window. The element
 * itself still hears them. */
export const untilLifted = (target: EventTarget, ids: readonly number[], heard: (event: Lifted) => void): void => {
  const done = new AbortController();
  const lifted = (event: Event) => {
    const later = event as Lifted;
    heard(later);
    const down = new Set(Array.from(later.touches, (finger) => finger.identifier));
    if (!ids.some((id) => down.has(id))) {
      done.abort();
    }
  };
  target.addEventListener("touchend", lifted, { signal: done.signal });
  target.addEventListener("touchcancel", lifted, { signal: done.signal });
};
