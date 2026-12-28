/**
 * What becomes of a page, decided in one place from what is known of it.
 *
 * A page in the shell's viewport is shown and runs. One out of it is
 * occluded: the engine throttles it as a background tab. One that comes into
 * view wakes, and a waking page works for 80 ms to 1.6 s, on processes the
 * shell's frames wait for: six waking at once as the overview opened held
 * them 40 to 90 ms. So a page that comes into view, or that the overview
 * shows, sleeps under a still of itself until its tile settles, and pages
 * wake one at a time after.
 */

import type { Motion } from "@domicile-svelte/svelte";

/**
 * - `shown`: in view, and it runs.
 * - `occluded`: its view is out of the viewport; the engine throttles it.
 * - `asleep`: its view is hidden, and its tile draws its still.
 * - `released`: no view draws it; it runs on until the engine unloads it.
 * - `unloaded`: the engine unloaded it.
 */
export type PresenceState = "shown" | "occluded" | "asleep" | "released" | "unloaded";

export type PresenceFacts = {
  /** A screen cast or picker takes its frames: it draws whatever else holds. */
  captured: boolean;
  /**
   * It left view and its still is being taken. A capture needs a drawn
   * page, and a covered page draws nothing, so without this a phone's
   * Recents never gets a still of a page.
   */
  stilling: boolean;
  /** The shell draws over every window, as a phone's home screen does. */
  covered: boolean;
  /** Its tile, or its workspace when it floats, shows on a screen. */
  inView: boolean;
  overview: boolean;
  /** It has the keyboard: it never sleeps, as a hidden view takes no focus. */
  active: boolean;
  /** It sleeps under its still. */
  asleep: boolean;
  /** Out of view long enough to be let go. */
  letGo: boolean;
  discarded: boolean;
};

export const presenceOf = (facts: PresenceFacts): PresenceState => {
  if (facts.covered) {
    return facts.captured || facts.stilling ? "shown" : "released";
  }
  if (facts.captured) {
    return "shown";
  }
  if (facts.asleep && (facts.overview || !facts.active)) {
    return facts.letGo ? "released" : "asleep";
  }
  if (!facts.overview && facts.inView) {
    return "shown";
  }
  if (facts.discarded) {
    return "unloaded";
  }
  // The overview shows every page that runs, and wakes none that does not.
  if (facts.overview) {
    return "shown";
  }
  return facts.letGo ? "released" : "occluded";
};

/** Whether a view draws a page in `state`: it is attached, shown or not. */
export const isDrawnIn = (state: PresenceState): boolean =>
  state === "shown" || state === "occluded" || state === "asleep";

/** The motion a page's view takes in `state`, with its tile `moving` or not. */
export const motionIn = (state: PresenceState, moving: boolean): Motion =>
  state === "asleep" ? "asleep" : moving ? "moving" : "settled";

/** Which of `waiting` wakes first: the active window, then the first to sleep. */
export const nextToWake = (waiting: readonly string[], active: string | undefined): string | undefined =>
  active !== undefined && waiting.includes(active) ? active : waiting[0];
