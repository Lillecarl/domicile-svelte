import { type Owing, owe } from "@domicile-svelte/svelte";

/**
 * The ring of an incoming call, through feedbackd. Starting it is a D-Bus
 * call that answers an id later; the call can stop ringing before then, or
 * a new call can ring in. A start that answers after its turn is over owes
 * its end at once, so no ring outlives the call.
 */
export type RingerOwed =
  { readonly kind: "start"; readonly token: number } | { readonly kind: "end"; readonly id: number };

export type RingerPhase =
  | { readonly kind: "idle" }
  | { readonly kind: "starting"; readonly token: number }
  | { readonly kind: "ringing"; readonly id: number };

export interface Ringer extends Owing<RingerOwed> {
  readonly phase: RingerPhase;
  readonly next: number;
}

export const initialRinger: Ringer = { phase: { kind: "idle" }, next: 0, owed: [] };

/** A call rings in. A ring already started or starting goes on. */
export const rang = (ringer: Ringer): Ringer =>
  ringer.phase.kind !== "idle"
    ? ringer
    : owe(
        { ...ringer, phase: { kind: "starting", token: ringer.next }, next: ringer.next + 1 },
        { kind: "start", token: ringer.next },
      );

/** No call rings any more. */
export const hushed = (ringer: Ringer): Ringer => {
  switch (ringer.phase.kind) {
    case "idle":
      return ringer;
    case "starting":
      return { ...ringer, phase: { kind: "idle" } };
    case "ringing":
      return owe({ ...ringer, phase: { kind: "idle" } }, { kind: "end", id: ringer.phase.id });
  }
};

/** The start for `token` answered `id`, or undefined when it failed. */
export const started = (ringer: Ringer, token: number, id: number | undefined): Ringer => {
  if (ringer.phase.kind === "starting" && ringer.phase.token === token) {
    return { ...ringer, phase: id === undefined ? { kind: "idle" } : { kind: "ringing", id } };
  }
  return id === undefined ? ringer : owe(ringer, { kind: "end", id });
};
