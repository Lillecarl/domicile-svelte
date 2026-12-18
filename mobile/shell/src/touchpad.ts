// Touchpad mode: the phone is a USB touchpad for the computer at the other end
// of its cable until it locks. croshome's `fp4-touchpad` helper does the USB
// side, takes the touchscreen and the volume keys and turns the backlight off
// while it runs; the shell covers the screen and keeps it awake.

import { mdApple, mdMicrosoftWindows } from "@domicile-svelte/theme/glyphs";

/** The helper's `--mode`: what the computer is told the phone is. */
export enum TouchpadMode {
  /** A Magic Trackpad 2, for a Mac. */
  Apple = "apple",
  /** A Windows Precision Touchpad, for Windows and Linux. */
  Ptp = "ptp",
}

export type TouchpadChoice = { mode: TouchpadMode; label: string; icon: string };

export const TOUCHPAD_CHOICES: readonly TouchpadChoice[] = [
  { mode: TouchpadMode.Apple, label: "Mac", icon: mdApple },
  { mode: TouchpadMode.Ptp, label: "PC", icon: mdMicrosoftWindows },
];

/**
 * The helper's command line. `inhibit-idle` keeps the screen from blanking,
 * which would power the touch controller down, and passes stdin through:
 * closing it ends the helper, which puts the USB gadget back.
 */
export const touchpadArgv = (mode: TouchpadMode): string[] => [
  "domicile",
  "inhibit-idle",
  "--",
  "/run/wrappers/bin/sudo",
  "-n",
  // By name: sudo keeps the desk's PATH, so a profile's newer build wins.
  "fp4-touchpad",
  "run",
  "--mode",
  mode,
  "--dark",
];
