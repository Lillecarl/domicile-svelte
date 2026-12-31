/**
 * The shell's preferences that every page follows, kept in a state file the
 * phone shell writes and its apps read. An app page gets no shell options and
 * no session, so a file is its only way in. Design: docs/design/app-preferences.md.
 */
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { ListenedKind, type Watch } from "@domicile-desktop/sdk/system";

import { describe } from "./failure";
import { allowPinchZoom } from "./pinch-zoom";
import { rerun } from "./watch-service";

/** The shells' state files' directory, relative to home, as `files` resolves it. */
export const STATE_DIRECTORY = ".local/state/domicile-svelte";
/** The file's name in {@link STATE_DIRECTORY}, for the shell's `stateWriter`. */
export const PREFERENCES_FILE = "preferences.json";
const PATH = `${STATE_DIRECTORY}/${PREFERENCES_FILE}`;

export type Hand = "right" | "left";
export type Preferences = {
  hand: Hand;
  /** Whether a pinch magnifies the shell and its apps. A web page always decides for itself. */
  zoom: boolean;
};
export const DEFAULT_PREFERENCES: Preferences = { hand: "right", zoom: false };

/** The preferences in `text`: a value missing, of the wrong type or unparsable is the default. */
export const preferencesOf = (text: string): Preferences => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return DEFAULT_PREFERENCES;
  }
  const given: { hand?: unknown; zoom?: unknown } = typeof parsed === "object" && parsed !== null ? parsed : {};
  return { hand: given.hand === "left" ? "left" : "right", zoom: given.zoom === true };
};

/** The file's text for `preferences`. */
export const preferencesText = (preferences: Preferences): string => JSON.stringify({ version: 1, ...preferences });

/** Sets each preference on the document root: the theme's shared CSS selects the hand, and the zoom is a rule of its own. */
export const applyPreferences = (root: HTMLElement, preferences: Preferences): void => {
  root.dataset.hand = preferences.hand;
  allowPinchZoom(root, preferences.zoom);
};

/**
 * Saves the shell's preferences with `save`, once the shell has its options:
 * before, they are the defaults, and open apps would follow them for a moment.
 */
export const preferencesSaver =
  (save: (text: string) => unknown) =>
  (optionsKnown: boolean, preferences: Preferences): void => {
    if (optionsKnown) void save(preferencesText(preferences));
  };

type Page = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

const kindOf = (error: unknown): string =>
  error instanceof Error
    ? error.name
    : typeof error === "object" && error !== null && "kind" in error
      ? String(error.kind)
      : String(error);

/** Logs each kind of failure once: a page shown many times fails the same way each time. */
export const failedOnce = (log: (...data: unknown[]) => void = console.error) => {
  const told = new Set<string>();
  return (what: string, error: unknown) => {
    const kind = `${what}: ${kindOf(error)}`;
    if (told.has(kind)) return;
    told.add(kind);
    log(`[preferences] ${what}:`, describe(error));
  };
};

/**
 * Follows the preferences file: `apply` hears the preferences at start and on
 * each change, until the returned function stops it. Nothing waits for the
 * file: until a read answers, the page keeps what it has.
 *
 * A watch on the directory brings changes, as the phone's Settings window
 * leaves an app behind it visible. The page being shown reads again and
 * restarts a watch that ended, because a locked desk refuses an app's reads
 * and watches, and unlocking shows the page again.
 */
export const followPreferences = (
  files: Pick<Files, "readText" | "watch">,
  apply: (preferences: Preferences) => void,
  page: Page = document,
  failed: (what: string, error: unknown) => void = failedOnce(),
): (() => void) => {
  let stopped = false;
  let watch: Watch | undefined;
  let starting: Promise<void> | undefined;

  // One read at a time, so an old text never lands after a newer one.
  const read = rerun(
    async () => {
      if (stopped) return;
      const answer = await files.readText(PATH);
      if (stopped) return;
      answer.match({
        Ok: (text) => apply(preferencesOf(text)),
        Err: (error) => failed("read", error),
      });
    },
    (error) => failed("read", error),
  );

  const follow = async (started: Watch): Promise<void> => {
    const reader = started.items.getReader();
    for (;;) {
      const next = await reader.read().catch(() => ({ done: true, value: undefined }) as const);
      if (next.done) break;
      if (next.value.kind === ListenedKind.Missed || next.value.item.endsWith(`/${PATH}`)) read();
    }
    if (watch === started) watch = undefined;
    try {
      (await started.ended).match({ Ok: () => undefined, Err: (error) => failed("watch", error) });
    } catch (error) {
      failed("watch", error);
    }
  };

  const begin = async (): Promise<void> => {
    const answer = await files.watch(STATE_DIRECTORY).catch((error: unknown) => {
      failed("watch", error);
      return undefined;
    });
    const started = answer?.match({
      Ok: (ok): Watch | undefined => ok,
      Err: (error) => {
        failed("watch", error);
        return undefined;
      },
    });
    if (started === undefined) return;
    if (stopped) {
      started.stop();
      return;
    }
    watch = started;
    void follow(started);
  };

  // A watch still starting is awaited, not started twice.
  const startWatch = (): Promise<void> => {
    if (watch !== undefined) return Promise.resolve();
    starting ??= begin().finally(() => (starting = undefined));
    return starting;
  };

  // The watch first, then the read: a write between the two is then heard.
  const refresh = async (): Promise<void> => {
    await startWatch();
    if (!stopped) read();
  };

  const shown = () => {
    if (page.visibilityState === "visible") void refresh();
  };
  page.addEventListener("visibilitychange", shown);
  void refresh();

  return () => {
    stopped = true;
    page.removeEventListener("visibilitychange", shown);
    watch?.stop();
    watch = undefined;
  };
};
