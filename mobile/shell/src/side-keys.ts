/**
 * The phone's side keys, and their chords: a volume key and Power pressed
 * together, as Android's Volume Down and Power screenshot. A volume key waits
 * `VOLUME_WAIT_MS` for Power, as Android's chord debounce, so the chord moves no
 * volume. Power waits `CHORD_MS` for a volume key, then acts on its release;
 * held `LONG_MS`, it is a long press instead, as Android's power menu.
 */

export type SideKey = "up" | "down" | "power";

export type SideEffect =
  | { kind: "volume"; key: "up" | "down" }
  | { kind: "power" }
  | { kind: "long" }
  | { kind: "chord"; key: "up" | "down" }
  /** Call `expire(press)` after this many milliseconds. */
  | { kind: "wait"; ms: number; press: number };

export const CHORD_MS = 300;
/** Android's SCREENSHOT_CHORD_DEBOUNCE_DELAY_MILLIS: short enough that a step does not feel late. */
export const VOLUME_WAIT_MS = 150;
export const LONG_MS = 500;

export const sideKeys = () => {
  let power: { at: number; released: boolean; waited: boolean } | undefined;
  let volume: { key: "up" | "down"; at: number } | undefined;

  const press = (key: SideKey, now: number): SideEffect[] => {
    if (key === "power") {
      if (volume !== undefined) {
        const { key: chord } = volume;
        volume = undefined;
        return [{ kind: "chord", key: chord }];
      }
      power = { at: now, released: false, waited: false };
      return [{ kind: "wait", ms: CHORD_MS, press: now }];
    }
    if (power !== undefined && now - power.at <= CHORD_MS) {
      power = undefined;
      return [{ kind: "chord", key }];
    }
    volume = { key, at: now };
    return [{ kind: "wait", ms: VOLUME_WAIT_MS, press: now }];
  };

  /**
   * A wait of the press at `press` is over, unless a chord took it or a later
   * press started its own. A volume key acts. Released, it acts; still held after the chord
   * wait, it waits for the long press; still held after that, it is one.
   */
  const expire = (press: number): SideEffect[] => {
    if (volume?.at === press) {
      const { key } = volume;
      volume = undefined;
      return [{ kind: "volume", key }];
    }
    if (power?.at !== press) {
      return [];
    }
    if (!power.released && !power.waited) {
      power = { ...power, waited: true };
      return [{ kind: "wait", ms: LONG_MS - CHORD_MS, press }];
    }
    const { released } = power;
    power = undefined;
    return [released ? { kind: "power" } : { kind: "long" }];
  };

  /** Power came up. Inside the chord wait it acts when that ends; after it, at once. */
  const release = (): SideEffect[] => {
    if (power === undefined || power.released) {
      return [];
    }
    if (!power.waited) {
      power = { ...power, released: true };
      return [];
    }
    power = undefined;
    return [{ kind: "power" }];
  };

  return { press, expire, release };
};

/** What a side-key chord does; `shell_options` picks one per chord. */
export const CHORD_ACTIONS = ["none", "screenshot", "record", "mute", "keypad", "recents", "explode"] as const;
export type ChordAction = (typeof CHORD_ACTIONS)[number];
