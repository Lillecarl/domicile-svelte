/**
 * The radio modes a modem may use (MMModemMode) and the one it prefers, as
 * ModemManager's CurrentModes and SupportedModes hold them. Pure: client.ts
 * sets them.
 */

export const G2 = 1 << 1;
export const G3 = 1 << 2;
export const G4 = 1 << 3;
export const G5 = 1 << 4;

/** Slowest first. Circuit-switched (bit 0) rides along in some mixes and has no switch. */
const RADIO_MODES = [G2, G3, G4, G5] as const;
const RADIO = G2 | G3 | G4 | G5;

export const MODE_NAMES: Readonly<Record<number, string>> = {
  0: "None",
  [G2]: "2G",
  [G3]: "3G",
  [G4]: "4G",
  [G5]: "5G",
};

/** The modes a modem may use and the one it prefers; `preferred` 0 is none. */
export type Modes = { readonly allowed: number; readonly preferred: number };

const isMode = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** A `(uu)` as the bus gives it, an array of two. */
export const modesOf = (value: unknown): Modes | undefined =>
  Array.isArray(value) && isMode(value[0]) && isMode(value[1]) ? { allowed: value[0], preferred: value[1] } : undefined;

/** An `a(uu)`; a malformed pair is left out. */
export const supportedModesOf = (value: unknown): Modes[] =>
  Array.isArray(value) ? value.flatMap((pair) => modesOf(pair) ?? []) : [];

/** The radio modes some supported mix allows, slowest first: one switch each. */
export const switchable = (supported: readonly Modes[]): number[] =>
  RADIO_MODES.filter((mode) => supported.some(({ allowed }) => (allowed & mode) !== 0));

const mixesOf = (supported: readonly Modes[], allowed: number): Modes[] =>
  supported.filter((each) => (each.allowed & RADIO) === (allowed & RADIO));

/**
 * `current` with `mode` turned on or off, as a mix the modem supports. It keeps
 * the preferred mode while the modem offers it, and prefers the fastest offered
 * otherwise. Undefined when no mode would be left, or the modem has no such mix.
 */
export const toggled = (current: Modes, supported: readonly Modes[], mode: number, on: boolean): Modes | undefined => {
  const allowed = on ? current.allowed | mode : current.allowed & ~mode;
  if ((allowed & RADIO) === 0) return undefined;
  const mixes = mixesOf(supported, allowed);
  return (
    mixes.find(({ preferred }) => preferred === current.preferred) ??
    mixes.toSorted((a, b) => b.preferred - a.preferred)[0]
  );
};

/** The preferred modes the modem offers with the modes `current` allows, none (0) first. */
export const preferredChoices = (current: Modes, supported: readonly Modes[]): number[] =>
  [...new Set(mixesOf(supported, current.allowed).map(({ preferred }) => preferred))].sort((a, b) => a - b);

/** `current` preferring `preferred`; undefined when the modem does not offer that. */
export const withPreferred = (current: Modes, supported: readonly Modes[], preferred: number): Modes | undefined =>
  mixesOf(supported, current.allowed).find((mix) => mix.preferred === preferred);
