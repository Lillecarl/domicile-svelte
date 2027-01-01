/**
 * What the lock screen shows of the notifications that came while locked.
 * Domicile hands the shell every notification, locked or not, so what a
 * stranger may read is decided here alone.
 */

/** How much of a notification a locked phone shows, from least to most. */
export const LOCK_MODES = ["none", "app", "title", "text"] as const;
export type LockMode = (typeof LOCK_MODES)[number];

/** Each app's own mode, by the name it sends its notifications under. */
export type AppModes = ReadonlyMap<string, LockMode>;

const isMode = (word: string): word is LockMode => (LOCK_MODES as readonly string[]).includes(word);

/** `lines` are a mode, a space and the app's name each, as `title Messages`; one that is not is left out. */
export const appModes = (lines: readonly string[]): AppModes =>
  new Map(
    lines.flatMap((line): [string, LockMode][] => {
      const [mode = "", ...name] = line.trim().split(" ");
      const app = name.join(" ").trim();
      return isMode(mode) && app !== "" ? [[app, mode]] : [];
    }),
  );

/** The lines with `app` set to `mode`, or without it for undefined. */
export const withAppMode = (lines: readonly string[], app: string, mode: LockMode | undefined): string[] => {
  const modes = new Map(appModes(lines));
  modes.delete(app);
  if (mode !== undefined) modes.set(app, mode);
  return [...modes].map(([name, each]) => `${each} ${name}`);
};

/** A notification as the lock screen gets it. */
export type Arrived = {
  readonly key: string;
  /** Empty for a sender that gave no name. */
  readonly app: string;
  /** Undefined while the lock keeps it from the shell, as a text's sender. */
  readonly title?: string;
  readonly text?: string;
  readonly time: number;
  /** From a private window: never more than its app. */
  readonly secret?: boolean;
};

/** One card of the lock screen, with nothing in it that its mode hides. */
export type LockCard = {
  readonly key: string;
  readonly app: string;
  readonly time: number;
  /** How many notifications it stands for. */
  readonly count: number;
  readonly title?: string;
  /** Shown on a tap. */
  readonly text?: string;
};

/** What holds for every app, and each app's own. */
export type LockChoice = { readonly mode: LockMode; readonly apps: AppModes };

export const modeOf = ({ mode, apps }: LockChoice, app: string): LockMode => apps.get(app) ?? mode;

/** Whether a mode shows who or what a notification is about. */
export const showsTitle = (mode: LockMode): boolean => mode === "title" || mode === "text";

/**
 * The `since` of {@link lockCards} for a phone that goes dark or locks with
 * `listed` on it: later than the newest of them. Not `now`, which is late: the
 * shell hears of the lock some 100 ms after it, and a notification from in
 * between is older. `now` only before the list is known, as in a reloaded shell.
 */
export const unseenFrom = (listed: readonly Pick<Arrived, "time">[] | undefined, now: number): number =>
  listed === undefined ? now : Math.max(0, ...listed.map(({ time }) => time)) + 1;

/**
 * The cards for what arrived at `since` or later, newest first. An app that
 * shows its name alone has one card, however many came.
 */
export const lockCards = (arrived: readonly Arrived[], since: number, choice: LockChoice): LockCard[] => {
  const cards = new Map<string, LockCard>();
  for (const { key, app, title = "", text = "", time, secret = false } of arrived
    .filter((each) => each.time >= since)
    .toSorted((a, b) => b.time - a.time)) {
    const mode = modeOf(choice, app);
    if (mode === "none") continue;
    if (!secret && title !== "" && showsTitle(mode)) {
      cards.set(key, { key, app, time, count: 1, title, ...(mode === "text" && text !== "" ? { text } : {}) });
    } else {
      const alone = `app:${app}`;
      const card = cards.get(alone) ?? { key: alone, app, time, count: 0 };
      cards.set(alone, { ...card, count: card.count + 1 });
    }
  }
  return [...cards.values()];
};

/** `texts` with `text` in it, in the place of the one with its key; its first time stays. */
export const withText = (texts: readonly Arrived[], text: Arrived): Arrived[] =>
  texts.some(({ key }) => key === text.key)
    ? texts.map((each) => (each.key === text.key ? { ...text, time: each.time } : each))
    : [...texts, text];

const MOST_NOTIFIERS = 60;

/** The names apps sent notifications under, the last to send first, for Settings to list. The same array when none is new. */
export const withNotifiers = (known: readonly string[], names: readonly string[]): readonly string[] => {
  const fresh = [...new Set(names)].filter((name) => name !== "" && !known.includes(name));
  return fresh.length === 0 ? known : [...fresh, ...known].slice(0, MOST_NOTIFIERS);
};

/** The names as kept in storage; none for text that is no list of them. */
export const readNotifiers = (text: string | null): string[] => {
  try {
    const parsed: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((each): each is string => typeof each === "string") : [];
  } catch {
    return [];
  }
};
