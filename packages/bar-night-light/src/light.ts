/**
 * The night light: follows its schedule, and a hand toggle against it that
 * lasts until the schedule next changes. Ported from manganese's
 * night-light.ts and night-light-override.ts.
 */
import { colorTemperature } from "./color-temperature";
import { type Night, nightEnd, nightsAround, type Schedule, strengthAt } from "./schedule";

/** The night light held on or off, until `until` (ms since the epoch) or for good. */
export type Override = { readonly on: boolean; readonly until?: number };

export type NightLightSettings = {
  /** When it comes on by itself, or `undefined` for only by hand. */
  readonly schedule: Schedule | undefined;
  /** 0 to 100. */
  readonly warmth: number;
};

export type NightLightDeps = {
  /** Sets the screens' white, in kelvin. */
  tint: (kelvin: number) => void;
  now: () => Date;
  /** Calls `tick` every `ms` until the returned function stops it. */
  every: (ms: number, tick: () => void) => () => void;
  stored: () => Override | undefined;
  store: (override: Override | undefined) => void;
  /** Hears whether the screens are warm, or warming, on each change. */
  changed: (on: boolean) => void;
};

/** Often enough to ease smoothly. */
const TICK_MS = 15_000;

export type NightLight = {
  /**
   * Off when on and on when off, as macOS does: against the schedule until
   * its next change, or for good without one.
   */
  toggle: () => void;
  /** Tints the screens by `settings` until the returned function stops it. */
  run: (settings: NightLightSettings) => () => void;
};

export const nightLight = ({ tint, now, every, stored, store, changed }: NightLightDeps): NightLight => {
  let on = false;
  let override = stored();
  let settings: NightLightSettings | undefined;
  // The last temperature sent, so each tick sends only a change.
  let sent: number | undefined;

  const nights = (at: Date): Night[] => (settings?.schedule === undefined ? [] : nightsAround(at, settings.schedule));

  const hold = (next: Override | undefined) => {
    override = next;
    store(next);
  };

  const follow = () => {
    const at = now();
    if (override?.until !== undefined && at.getTime() >= override.until) {
      hold(undefined);
    }
    const strength = override === undefined ? strengthAt(at, nights(at)) : Number(override.on);
    if (on !== strength > 0) {
      on = strength > 0;
      changed(on);
    }
    if (settings !== undefined) {
      const kelvin = colorTemperature(settings.warmth, strength);
      if (kelvin !== sent) {
        sent = kelvin;
        tint(kelvin);
      }
    }
  };

  return {
    run: (given) => {
      settings = given;
      sent = undefined;
      follow();
      const stop = every(TICK_MS, follow);
      return () => {
        stop();
        settings = undefined;
      };
    },
    toggle: () => {
      const at = now();
      const tonight = nights(at);
      const turnOn = !on;
      hold(
        turnOn === strengthAt(at, tonight) > 0 ? undefined : { on: turnOn, until: nightEnd(at, tonight)?.getTime() },
      );
      follow();
    },
  };
};

/** A stored override, or none when it is not one. */
export const parseOverride = (stored: string | null): Override | undefined => {
  if (stored === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null || !("on" in parsed) || typeof parsed.on !== "boolean") {
      return undefined;
    }
    const until = "until" in parsed ? parsed.until : undefined;
    if (until !== undefined && typeof until !== "number") {
      return undefined;
    }
    return until === undefined ? { on: parsed.on } : { on: parsed.on, until };
  } catch {
    return undefined;
  }
};
