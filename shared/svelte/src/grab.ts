import type { Gesture, Gestures } from "@domicile-desktop/sdk/desktop/gestures";

/**
 * Grab `gestures` until the returned stop is called, and hear each phase of
 * them with `heard`. Return it from an `$effect`. A gesture the desk refuses
 * is logged and skipped; the others still bind.
 */
export const grabGestures = (
  desk: Pick<Gestures, "grab" | "ungrab" | "on">,
  gestures: readonly string[],
  heard: (gesture: Gesture) => void,
): (() => void) => {
  const grabbed = gestures.filter((gesture) => {
    try {
      desk.grab(gesture);
      return true;
    } catch (error) {
      console.error("[gestures] grabbing", gesture, error);
      return false;
    }
  });
  const unlisten = desk.on("gesture", heard);
  return () => {
    unlisten();
    for (const gesture of grabbed) desk.ungrab(gesture);
  };
};
