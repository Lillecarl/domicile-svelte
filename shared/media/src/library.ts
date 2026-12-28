/**
 * The photos and videos in the home, newest first and grouped by day. Pure.
 */
import { mediaOf } from "@domicile-svelte/files/media";

export type Shot = {
  readonly path: string;
  readonly name: string;
  readonly kind: "image" | "video";
  /** When it was taken, in ms since the epoch. */
  readonly taken: number;
};

export type Day = { readonly key: string; readonly label: string; readonly shots: readonly Shot[] };

/** The folders under the home that hold photos and videos. */
export const FOLDERS = ["Pictures", "Videos", "DCIM"] as const;

// IMG_20261228_231502.jpg, VID_…, PXL_20250704_101112345.jpg: what Android cameras write.
const CAMERA_NAME = /^[A-Z]{3}_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/;

/** When `name` was taken, as a camera's name says; else `modifiedMs`. */
export const takenAt = (name: string, modifiedMs: number): number => {
  const found = CAMERA_NAME.exec(name);
  if (found === null) {
    return modifiedMs;
  }
  const [year, month, day, hour, minute, second] = found.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const at = new Date(year, month - 1, day, hour, minute, second);
  return at.getMonth() === month - 1 && at.getDate() === day ? at.getTime() : modifiedMs;
};

/** The shot at `path`, or `undefined` for anything not a photo or a video. */
export const shotOf = (path: string, taken: number): Shot | undefined => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const kind = mediaOf(name)?.kind;
  return kind === "image" || kind === "video" ? { path, name, kind, taken } : undefined;
};

const dayKey = (ms: number): string => {
  const at = new Date(ms);
  return `${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`;
};

/** `shots`, newest first, in one group per local day; today and yesterday by name. */
export const byDay = (shots: readonly Shot[], now: number, locale?: string): Day[] => {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now).setDate(new Date(now).getDate() - 1));
  const long = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const days = new Map<string, Shot[]>();
  for (const shot of [...shots].sort((a, b) => b.taken - a.taken)) {
    const key = dayKey(shot.taken);
    days.set(key, [...(days.get(key) ?? []), shot]);
  }
  return [...days].map(([key, each]) => ({
    key,
    label: key === today ? "Today" : key === yesterday ? "Yesterday" : long.format(each[0]?.taken),
    shots: each,
  }));
};
