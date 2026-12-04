/** The days of a calendar. A day is a UTC `Date`, so no time zone moves it. */

const DAY_MS = 86_400_000;

export const day = (year: number, month: number, date: number): Date => {
  // Date.UTC takes a year under 100 as 19xx.
  const made = new Date(Date.UTC(2000, month - 1, date));
  made.setUTCFullYear(year, month - 1, date);
  return made;
};

export const addDays = (from: Date, days: number): Date => new Date(from.getTime() + days * DAY_MS);

/** The same date `months` later, or the last of that month. */
export const addMonths = (from: Date, months: number): Date => {
  const first = day(from.getUTCFullYear(), from.getUTCMonth() + 1 + months, 1);
  const last = day(first.getUTCFullYear(), first.getUTCMonth() + 2, 0).getUTCDate();
  return addDays(first, Math.min(from.getUTCDate(), last) - 1);
};

/** Monday 0 to Sunday 6. */
export const weekday = (of: Date): number => (of.getUTCDay() + 6) % 7;

/** The ISO 8601 week, which its Thursday places in a year. */
export const weekOf = (of: Date): { year: number; week: number } => {
  const thursday = addDays(of, 3 - weekday(of));
  const year = thursday.getUTCFullYear();
  return { year, week: Math.floor((thursday.getTime() - day(year, 1, 1).getTime()) / DAY_MS / 7) + 1 };
};

/** The month of `of` as whole weeks, Monday first. */
export const weeksOf = (of: Date): Date[][] => {
  const first = day(of.getUTCFullYear(), of.getUTCMonth() + 1, 1);
  const start = addDays(first, -weekday(first));
  const last = addDays(addMonths(first, 1), -1);
  const weeks = Math.ceil((weekday(first) + last.getUTCDate()) / 7);
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, at) => addDays(start, week * 7 + at)),
  );
};
