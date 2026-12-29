/**
 * The vibration strength of each kind of event, as a feedbackd theme. The
 * theme names feedbackd's own `default` as its parent and overrides only the
 * vibrations of a kind whose strength is not 100 %, scaled from the parent's.
 */

/** The kinds of event a strength each, as the shell's options name them. */
export const VIBRATION_KINDS = ["vibrateKeys", "vibrateCalls", "vibrateNotifications", "vibrateAlarms"] as const;
export type VibrationKind = (typeof VIBRATION_KINDS)[number];
export type Strengths = Readonly<Record<VibrationKind, number>>;

/** The theme's name: feedbackd reads it from `~/.config/feedbackd/themes/domicile.json` once GSettings names it. */
export const THEME_NAME = "domicile";
export const THEME_PATH = `.config/feedbackd/themes/${THEME_NAME}.json`;

/** feedbackd's names for its events, by kind; an event of no kind keeps its vibration. */
export const kindOf = (event: string): VibrationKind | undefined => {
  if (event.startsWith("key-") || event.startsWith("button-")) {
    return "vibrateKeys";
  }
  if (event === "phone-incoming-call") {
    return "vibrateCalls";
  }
  if (
    event.startsWith("message-") ||
    event.startsWith("notification-") ||
    event.startsWith("power-") ||
    event === "phone-missed-call"
  ) {
    return "vibrateNotifications";
  }
  if (event.startsWith("alarm-") || event.startsWith("timeout-")) {
    return "vibrateAlarms";
  }
  return undefined;
};

// Untyped: feedbackd's own JSON, whose other members pass through unchanged.
export type Feedback = Readonly<Record<string, unknown>> & { readonly "event-name": string; readonly type: string };
export type Profile = { readonly name: string; readonly feedbacks: readonly Feedback[] };
export type Theme = { readonly name: string; readonly "parent-name"?: string; readonly profiles: readonly Profile[] };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFeedback = (value: unknown): value is Feedback =>
  isRecord(value) && typeof value["event-name"] === "string" && typeof value.type === "string";

const profileOf = (value: unknown): Profile | undefined =>
  isRecord(value) && typeof value.name === "string" && Array.isArray(value.feedbacks)
    ? { name: value.name, feedbacks: value.feedbacks.filter(isFeedback) }
    : undefined;

/** A theme file's profiles; undefined when the text is no theme. */
export const readTheme = (text: string): Theme | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed) || typeof parsed.name !== "string" || !Array.isArray(parsed.profiles)) {
    return undefined;
  }
  return {
    name: parsed.name,
    profiles: parsed.profiles.map(profileOf).filter((profile) => profile !== undefined),
  };
};

// feedbackd's default magnitude of a rumble and of a periodic vibration (fbd-feedback-vibra-*.c).
const DEFAULT_MAGNITUDE = 0.5;

const magnitude = (value: number, factor: number): number =>
  Math.round(Math.min(1, Math.max(0, value * factor)) * 1000) / 1000;

/** `feedback` at `factor` times its strength, or undefined when it is no vibration. */
export const scaled = (feedback: Feedback, factor: number): Feedback | undefined => {
  switch (feedback.type) {
    case "VibraRumble":
    case "VibraPeriodic": {
      const base = typeof feedback.magnitude === "number" ? feedback.magnitude : DEFAULT_MAGNITUDE;
      return { ...feedback, magnitude: magnitude(base, factor) };
    }
    case "VibraPattern": {
      const magnitudes = Array.isArray(feedback.magnitudes) ? feedback.magnitudes : [];
      return {
        ...feedback,
        magnitudes: magnitudes.map((value: unknown) => (typeof value === "number" ? magnitude(value, factor) : value)),
      };
    }
    default:
      return undefined;
  }
};

/**
 * Events the shell raises that feedbackd's default theme lacks, by the sound
 * naming spec's names: a cable plugged in or out (croshome#54). In `quiet`,
 * so the `silent` profile mutes them.
 */
export const SHELL_EVENTS: readonly Feedback[] = [
  { "event-name": "power-plug", type: "VibraPattern", magnitudes: [1, 0, 1], durations: [60, 90, 60] },
  { "event-name": "power-unplug", type: "VibraPattern", magnitudes: [1], durations: [200] },
];
const SHELL_PROFILE = "quiet";

const strengthOf = (feedback: Feedback, strengths: Strengths): number => {
  const kind = kindOf(feedback["event-name"]);
  return kind === undefined ? 100 : strengths[kind];
};

/** The theme over `parent` that gives each kind of event its strength in percent of the parent's. */
export const domicileTheme = (parent: Theme, strengths: Strengths): Theme => {
  const names = [...new Set([...parent.profiles.map((profile) => profile.name), SHELL_PROFILE])];
  return {
    name: THEME_NAME,
    "parent-name": "default",
    profiles: names
      .map((name) => {
        const inherited = parent.profiles
          .filter((profile) => profile.name === name)
          .flatMap((profile) => profile.feedbacks)
          .flatMap((feedback) => {
            const strength = strengthOf(feedback, strengths);
            const changed = strength === 100 ? undefined : scaled(feedback, strength / 100);
            return changed === undefined ? [] : [changed];
          });
        const own = name === SHELL_PROFILE ? SHELL_EVENTS : [];
        return {
          name,
          feedbacks: [
            ...inherited,
            ...own.map((feedback) => scaled(feedback, strengthOf(feedback, strengths) / 100) ?? feedback),
          ],
        };
      })
      .filter((profile) => profile.feedbacks.length > 0),
  };
};

/** The theme as feedbackd reads it from disk. */
export const themeText = (theme: Theme): string => `${JSON.stringify(theme, undefined, 2)}\n`;
