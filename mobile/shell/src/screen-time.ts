// Screen time: how long each app was in front, per local day. The phone
// keeps it in localStorage for KEEP_DAYS days; nothing leaves the phone.

/** Milliseconds in front, by local day ("2026-12-29") and app id. */
export type ScreenTime = Readonly<Record<string, Readonly<Record<string, number>>>>;

export type AppTime = { app: string; ms: number };
export type DayTime = { day: string; ms: number };

export const KEEP_DAYS = 30;

const MINUTE = 60_000;

/** The local date of `at`, as the record keys it. */
export const dayOf = (at: Date): string =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

const nextMidnight = (ms: number): number => {
  const day = new Date(ms);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
};

/** The day `back` days before `today`, local. */
const daysBefore = (today: Date, back: number): string =>
  dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - back));

/** `time` with `app` in front from `from` to `to` (epoch ms), split at each local midnight. */
export const credited = (time: ScreenTime, app: string, from: number, to: number): ScreenTime => {
  if (to <= from) return time;
  const days: Record<string, Record<string, number>> = { ...time };
  for (let start = from; start < to;) {
    const end = Math.min(to, nextMidnight(start));
    const day = dayOf(new Date(start));
    days[day] = { ...days[day], [app]: (days[day]?.[app] ?? 0) + (end - start) };
    start = end;
  }
  return days;
};

/** `time` without the days before the last `days`, today included. */
export const kept = (time: ScreenTime, today: Date, days = KEEP_DAYS): ScreenTime => {
  const oldest = daysBefore(today, days - 1);
  return Object.fromEntries(Object.entries(time).filter(([day]) => day >= oldest));
};

const lastDays = (today: Date, days: number): string[] =>
  Array.from({ length: days }, (_, at) => daysBefore(today, days - 1 - at));

/** Each app's time over the last `days` days, today included, most used first. */
export const totals = (time: ScreenTime, today: Date, days: number): AppTime[] => {
  const sums = new Map<string, number>();
  for (const day of lastDays(today, days))
    for (const [app, ms] of Object.entries(time[day] ?? {})) sums.set(app, (sums.get(app) ?? 0) + ms);
  return [...sums].map(([app, ms]) => ({ app, ms })).sort((one, other) => other.ms - one.ms);
};

/** Every app's time on each of the last `days` days, oldest first. */
export const perDay = (time: ScreenTime, today: Date, days: number): DayTime[] =>
  lastDays(today, days).map((day) => ({
    day,
    ms: Object.values(time[day] ?? {}).reduce((sum, ms) => sum + ms, 0),
  }));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The record localStorage holds; a malformed day or time is dropped, anything unreadable starts over. */
export const readScreenTime = (text: string | null): ScreenTime => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text ?? "{}");
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};
  return Object.fromEntries(
    Object.entries(parsed)
      .filter(
        (entry): entry is [string, Record<string, unknown>] => /^\d{4}-\d\d-\d\d$/.test(entry[0]) && isRecord(entry[1]),
      )
      .map(([day, apps]) => [
        day,
        Object.fromEntries(
          Object.entries(apps).filter(
            (entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] >= 0,
          ),
        ),
      ]),
  );
};

/** `ms` as a person reads it: "1 h 5 min", "12 min", "< 1 min". */
export const spoken = (ms: number): string => {
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 1) return "< 1 min";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};
