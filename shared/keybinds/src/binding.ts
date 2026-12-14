/** What a binding is about, in the order the explorer lists them. */
export const GROUPS = ["Apps", "Windows", "Stacks", "Focus", "Move", "Workspaces", "Media", "Desktop"] as const;
export type Group = (typeof GROUPS)[number];

/** A chord the shell grabs, what it does in words, and what it runs. */
export type Binding = {
  /** As the shell grabs it, sway-style: `Meta+Shift+H`. */
  chord: string;
  label: string;
  group: Group;
  run: () => void;
  /** The key table it is in; the root table when unset. See `resolve`. */
  table?: string;
  /** Whether it fires in a window that holds the desktop's shortcuts, as a VM viewer does. */
  whileInhibited?: boolean;
};

/** An open key table, by name. One that swallows keeps every chord it lacks from the tables under it. */
export type Table = { name: string; swallows?: boolean };

/**
 * The binding `chord` runs while `open` tables are open, the last opened last.
 * The table opened last is asked first, then the ones under it, then the
 * root table, unless a table that swallows stops the search.
 */
export const resolve = (bindings: readonly Binding[], chord: string, open: readonly Table[]): Binding | undefined => {
  const inTable = (name: string | undefined) =>
    bindings.find((each) => each.chord === chord && (each.table ?? ROOT) === (name ?? ROOT));
  for (const table of [...open].reverse()) {
    const found = inTable(table.name);
    if (found !== undefined || table.swallows === true) {
      return found;
    }
  }
  return inTable(ROOT);
};

/** The table a binding without one is in. */
export const ROOT = "root";

/** The modifiers a chord can hold, in the order a chord spells them. */
export const MODIFIERS = ["Meta", "Ctrl", "Alt", "Shift"] as const;
export type Modifier = (typeof MODIFIERS)[number];

/** A chord taken apart: its modifiers, and its key as the keyboard names it. */
export type Parts = { modifiers: ReadonlySet<Modifier>; key: string };

/**
 * `chord` taken apart. A letter's key is lower case, as the key is the same
 * with Shift held: `Meta+Shift+H` is Shift and Meta on the `h` key.
 */
export const partsOf = (chord: string): Parts => {
  const words = chord.split("+");
  const last = words.at(-1) ?? "";
  const modifiers = new Set(words.slice(0, -1).flatMap((word) => MODIFIERS.filter((each) => each === word)));
  return { key: /^[A-Za-z]$/u.test(last) ? last.toLowerCase() : last, modifiers };
};

const same = (a: ReadonlySet<Modifier>, b: ReadonlySet<Modifier>) =>
  a.size === b.size && [...a].every((each) => b.has(each));

/** A KeyboardEvent's `key` where the keysym name differs. */
const KEYSYMS: Readonly<Record<string, string>> = {
  Enter: "Return",
  " ": "space",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  AudioVolumeUp: "XF86AudioRaiseVolume",
  AudioVolumeDown: "XF86AudioLowerVolume",
  AudioVolumeMute: "XF86AudioMute",
  MediaPlayPause: "XF86AudioPlay",
  MediaTrackNext: "XF86AudioNext",
  MediaTrackPrevious: "XF86AudioPrev",
  MicrophoneVolumeMute: "XF86AudioMicMute",
  PrintScreen: "Print",
};

/** The unshifted keysym of a key Shift changes the character of, by its `code`. */
const BY_CODE: Readonly<Record<string, string>> = {
  Comma: "comma",
  Period: "period",
  BracketLeft: "bracketleft",
  BracketRight: "bracketright",
  ...Object.fromEntries([...Array(10).keys()].map((n) => [`Digit${n}`, `${n}`])),
};

/** What a key event presses, as `partsOf` takes a chord apart. */
export const partsOfEvent = (
  event: Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
): Parts => {
  const modifiers = new Set<Modifier>();
  for (const [held, name] of [
    [event.metaKey, "Meta"],
    [event.ctrlKey, "Ctrl"],
    [event.altKey, "Alt"],
    [event.shiftKey, "Shift"],
  ] as const) {
    if (held) {
      modifiers.add(name);
    }
  }
  const named =
    KEYSYMS[event.key] ??
    (BY_CODE[event.code] !== undefined && event.key.length === 1 ? BY_CODE[event.code] : undefined);
  const key = named ?? event.key;
  return { key: /^[A-Za-z]$/u.test(key) ? key.toLowerCase() : key, modifiers };
};

/**
 * Whether one of `chords` is the key `event` presses. The desktop runs a
 * grabbed chord as a shortcut and still hands the shell page its keydown, so a
 * page handler that also acts on it runs one press twice.
 */
export const grabs = (chords: readonly string[], event: Parameters<typeof partsOfEvent>[0]): boolean => {
  const pressed = partsOfEvent(event);
  return chords.some((chord) => {
    const { key, modifiers } = partsOf(chord);
    return key === pressed.key && same(modifiers, pressed.modifiers);
  });
};

/** Whether `binding` fires with exactly `held`, as the engine matches modifiers. */
export const firesWith = (binding: Binding, held: ReadonlySet<Modifier>): boolean =>
  same(partsOf(binding.chord).modifiers, held);

/**
 * The bindings on each key: with modifiers `held`, those that fire with
 * exactly them; with none held, every binding on the key.
 */
export const onKeys = (
  bindings: readonly Binding[],
  held: ReadonlySet<Modifier>,
): ReadonlyMap<string, readonly Binding[]> => {
  const keys = new Map<string, Binding[]>();
  for (const binding of bindings) {
    if (held.size === 0 || firesWith(binding, held)) {
      const { key } = partsOf(binding.chord);
      keys.set(key, [...(keys.get(key) ?? []), binding]);
    }
  }
  return keys;
};

/**
 * The bindings whose label, group or chord holds every word of `query`, in
 * group order then as listed. An empty query matches all.
 */
export const matching = (bindings: readonly Binding[], query: string): Binding[] => {
  const words = query
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word !== "");
  const found = bindings.filter((binding) => {
    const text = `${binding.label} ${binding.group} ${binding.chord} ${shownChord(binding.chord)}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  return GROUPS.flatMap((group) => found.filter((binding) => binding.group === group));
};

/** How the explorer writes a key: the character for a symbol keysym. */
const KEY_NAMES: Readonly<Record<string, string>> = {
  Down: "↓",
  Left: "←",
  Return: "Enter",
  Right: "→",
  Up: "↑",
  XF86AudioLowerVolume: "Volume Down",
  XF86AudioMicMute: "Mic Mute",
  XF86AudioMute: "Mute",
  XF86AudioRaiseVolume: "Volume Up",
  bracketleft: "[",
  bracketright: "]",
  comma: ",",
  period: ".",
  question: "?",
  slash: "/",
  space: "Space",
};

/** A key as a person reads it: `bracketleft` is `[`. */
export const shownKey = (key: string): string => KEY_NAMES[key] ?? key;

/** A chord as a person reads it: `Meta+bracketleft` is `Meta + [`. */
export const shownChord = (chord: string): string => {
  const words = chord.split("+");
  return [...words.slice(0, -1), shownKey(words.at(-1) ?? "")].join(" + ");
};
