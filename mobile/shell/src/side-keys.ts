/**
 * The phone's side keys, and their chords: a volume key and Power pressed
 * together, as Android's Volume Down and Power screenshot. Presses only: the
 * shell hears no release of a key pressed on its own page. Power waits
 * `CHORD_MS` for a volume key before it acts; a volume key acts at once, and
 * Power within `CHORD_MS` after it takes that step back and makes the chord.
 */

export type SideKey = "up" | "down" | "power";

export type SideEffect =
  | { kind: "volume"; key: "up" | "down" }
  | { kind: "power" }
  | { kind: "chord"; key: "up" | "down" }
  /** Call `expire(press)` after this many milliseconds. */
  | { kind: "wait"; ms: number; press: number };

export const CHORD_MS = 300;

const opposite = { up: "down", down: "up" } as const;

export const sideKeys = () => {
  let power: number | undefined;
  let volume: { key: "up" | "down"; at: number } | undefined;

  const press = (key: SideKey, now: number): SideEffect[] => {
    if (key === "power") {
      if (volume !== undefined && now - volume.at <= CHORD_MS) {
        const { key: chord } = volume;
        volume = undefined;
        return [
          { kind: "volume", key: opposite[chord] },
          { kind: "chord", key: chord },
        ];
      }
      power = now;
      return [{ kind: "wait", ms: CHORD_MS, press: now }];
    }
    if (power !== undefined && now - power <= CHORD_MS) {
      power = undefined;
      return [{ kind: "chord", key }];
    }
    volume = { key, at: now };
    return [{ kind: "volume", key }];
  };

  /**
   * The wait of the Power press at `press` is over: it acts, unless a chord
   * took it or a later press started its own wait.
   */
  const expire = (press: number): SideEffect[] => {
    if (power !== press) {
      return [];
    }
    power = undefined;
    return [{ kind: "power" }];
  };

  return { press, expire };
};

/** What a side-key chord does; `shell_options` picks one per chord. */
export const CHORD_ACTIONS = ["none", "screenshot", "record", "mute", "keypad", "recents", "explode"] as const;
export type ChordAction = (typeof CHORD_ACTIONS)[number];
