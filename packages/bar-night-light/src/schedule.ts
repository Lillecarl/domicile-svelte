/**
 * When the night light is on: from sunset to sunrise, or between two times of
 * day, easing in and out over half an hour as macOS does. Ported from
 * manganese's night-light-schedule.ts and night-light-options.ts.
 */
import { type Place, sunTimes } from "./sun-times";
import { ZONE_COORDINATES } from "./zone-coordinates";

/** Two times of day, in minutes after midnight. `to` before `from` is the next day. */
export type Hours = { readonly from: number; readonly to: number };

export type Schedule =
  | { readonly kind: "hours"; readonly hours: Hours }
  /** Sunset to sunrise at `place`, or `hours` on a day the sun neither rises nor sets. */
  | { readonly kind: "sun"; readonly place: Place; readonly hours: Hours };

/** One night: when the light starts to warm, and when it is back to neutral. */
export type Night = { readonly start: Date; readonly end: Date };

/** The night light's options, as the shell reads them. */
export type NightLightOptions = {
  readonly schedule: "sunset to sunrise" | "custom" | "off";
  /** `HH:MM`, for a custom schedule. */
  readonly from: string;
  readonly to: string;
  /** 0 to 100. */
  readonly warmth: number;
};

const EASE_MS = 30 * 60_000;

/**
 * The schedule `options` set in time zone `zone`, which places the sun, so it
 * needs no location. In a zone with no city, such as UTC, sunset to sunrise
 * keeps to the custom hours.
 */
export const scheduleOf = (options: NightLightOptions, zone: string): Schedule | undefined => {
  const hours = { from: minutes(options.from), to: minutes(options.to) };
  const place = ZONE_COORDINATES[zone];
  switch (options.schedule) {
    case "sunset to sunrise":
      return place === undefined ? { kind: "hours", hours } : { kind: "sun", place, hours };
    case "custom":
      return { kind: "hours", hours };
    case "off":
      return undefined;
  }
};

/** The nights that begin yesterday, today and tomorrow, in local time. */
export const nightsAround = (now: Date, schedule: Schedule): Night[] =>
  [-1, 0, 1].map((offset) => nightOf(now.getFullYear(), now.getMonth(), now.getDate() + offset, schedule));

/** How warm the light is at `now`, from 0 (neutral) to 1, easing at both ends. */
export const strengthAt = (now: Date, nights: readonly Night[]): number =>
  Math.max(
    0,
    ...nights.map(({ start, end }) =>
      now >= start && now < end
        ? Math.min(1, (now.getTime() - start.getTime()) / EASE_MS, (end.getTime() - now.getTime()) / EASE_MS)
        : 0,
    ),
  );

/** The end of the night `now` is in, or of the next one. */
export const nightEnd = (now: Date, nights: readonly Night[]): Date | undefined =>
  nights.find(({ end }) => end > now)?.end;

const nightOf = (year: number, month: number, day: number, schedule: Schedule): Night => {
  if (schedule.kind === "hours") {
    return hoursNight(year, month, day, schedule.hours);
  }
  // A `Date` carries the day after a month's last into the next month.
  const next = new Date(year, month, day + 1);
  const today = sunTimes(year, month, day, schedule.place);
  const tomorrow = sunTimes(next.getFullYear(), next.getMonth(), next.getDate(), schedule.place);
  return today.zip(tomorrow).match({
    None: () => hoursNight(year, month, day, schedule.hours),
    Some: ([{ sunset }, { sunrise }]) => ({ start: sunset, end: sunrise }),
  });
};

const hoursNight = (year: number, month: number, day: number, { from, to }: Hours): Night => ({
  start: new Date(year, month, day, 0, from),
  end: new Date(year, month, day + (to <= from ? 1 : 0), 0, to),
});

/** `HH:MM` as minutes after midnight. */
const minutes = (time: string): number => {
  const [hours = "", rest = ""] = time.split(":");
  return Number(hours) * 60 + Number(rest);
};
