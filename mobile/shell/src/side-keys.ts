/**
 * The phone's side keys, and their combinations: a volume key and Power
 * pressed together, as Android's Volume Down and Power screenshot; both volume
 * keys together; and Power pressed twice, as Android's camera gesture. A volume
 * key waits `VOLUME_WAIT_MS` for Power or the other volume key, as Android's
 * chord debounce, so a combination moves no volume. Power waits `CHORD_MS` for
 * a volume key or a second press, then acts on its release; held `LONG_MS`, it
 * is a long press instead, as Android's power menu.
 */

export type SideKey = "up" | "down" | "power";

/** A combination, by the shell option that names what it does. */
export type Combo = "volumeDownPower" | "volumeUpPower" | "volumeUpDown" | "powerTwice";

export type SideEffect =
  | { kind: "volume"; key: "up" | "down" }
  | { kind: "power" }
  | { kind: "long" }
  /** `otherwise` is what the keys do alone, for a combination set to nothing. */
  | { kind: "combo"; combo: Combo; otherwise: readonly SideEffect[] }
  /** Call `expire(press)` after this many milliseconds. */
  | { kind: "wait"; ms: number; press: number };

export const CHORD_MS = 300;
/** Android's SCREENSHOT_CHORD_DEBOUNCE_DELAY_MILLIS: short enough that a step does not feel late. */
export const VOLUME_WAIT_MS = 150;
export const LONG_MS = 500;

const POWER_CHORDS = { up: "volumeUpPower", down: "volumeDownPower" } as const satisfies Record<string, Combo>;

export const sideKeys = () => {
  let power: { at: number; released: boolean; waited: boolean } | undefined;
  let volume: { key: "up" | "down"; at: number } | undefined;

  const press = (key: SideKey, now: number): SideEffect[] => {
    if (key === "power") {
      if (volume !== undefined) {
        const { key: chord } = volume;
        volume = undefined;
        return [{ kind: "combo", combo: POWER_CHORDS[chord], otherwise: [] }];
      }
      // Only a press let go counts: a held key's repeat is no second press.
      if (power?.released === true && !power.waited) {
        power = undefined;
        return [{ kind: "combo", combo: "powerTwice", otherwise: [{ kind: "power" }, { kind: "power" }] }];
      }
      power = { at: now, released: false, waited: false };
      return [{ kind: "wait", ms: CHORD_MS, press: now }];
    }
    if (power !== undefined && now - power.at <= CHORD_MS) {
      power = undefined;
      return [{ kind: "combo", combo: POWER_CHORDS[key], otherwise: [] }];
    }
    if (volume !== undefined && volume.key !== key) {
      const first = volume.key;
      volume = undefined;
      return [
        {
          kind: "combo",
          combo: "volumeUpDown",
          otherwise: [
            { kind: "volume", key: first },
            { kind: "volume", key },
          ],
        },
      ];
    }
    const earlier: SideEffect[] = volume === undefined ? [] : [{ kind: "volume", key: volume.key }];
    volume = { key, at: now };
    return [...earlier, { kind: "wait", ms: VOLUME_WAIT_MS, press: now }];
  };

  /**
   * A wait of the press at `press` is over, unless a combination took it or a later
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

/** What a combination does; `shell_options` picks one per combination, or an app by `opensApp`. */
export const COMBO_ACTIONS = [
  "none",
  "screenshot",
  "record",
  "mute",
  "keypad",
  "recents",
  "explode",
  "lock",
  "flashlight",
] as const;
export type ComboAction = (typeof COMBO_ACTIONS)[number];

const APP = "app:";

/** The stored value that opens the app whose desktop file ID is `id`. */
export const opensApp = (id: string) => `${APP}${id}`;

/** What a stored value does: one of `COMBO_ACTIONS`, an app to open, or nothing for a value it does not know. */
export const comboDoes = (value: string): { action: ComboAction } | { app: string } => {
  if (value.startsWith(APP)) {
    const app = value.slice(APP.length);
    return app === "" ? { action: "none" } : { app };
  }
  const action = COMBO_ACTIONS.find((each) => each === value);
  return { action: action ?? "none" };
};
