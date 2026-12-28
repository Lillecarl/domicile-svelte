import type { Domicile } from "@domicile-desktop/sdk/shell";
import { createContext } from "svelte";

/** A value each shell makes once, on first use, and keeps: see {@link useRetained}. */
export type Retainable<T extends object> = {
  readonly make: (domicile: Domicile) => T;
  readonly kept: WeakMap<Retained, T>;
};

/** Declares a value a component keeps beyond its own mount, such as a hold a switch took. */
export const retainable = <T extends object>(make: (domicile: Domicile) => T): Retainable<T> => ({
  make,
  kept: new WeakMap(),
});

/**
 * The values one shell keeps for its components. Each is made inside this
 * registry's own effect scope, so its effects end with the shell, not with
 * the component that first asked: a tile in a closing shade, or one bar item
 * of several, neither drops nor duplicates it.
 */
export class Retained {
  readonly #domicile: Domicile;
  readonly #scope: (run: () => void) => () => void;
  readonly #stops: (() => void)[] = [];

  /** `scope` runs a value's making where its effects live; the shell's own root unless a test says. */
  constructor(domicile: Domicile, scope: (run: () => void) => () => void = (run) => $effect.root(run)) {
    this.#domicile = domicile;
    this.#scope = scope;
  }

  get<T extends object>(what: Retainable<T>): T {
    const kept = what.kept.get(this);
    if (kept !== undefined) {
      return kept;
    }
    const box: { made?: T } = {};
    this.#stops.push(
      this.#scope(() => {
        box.made = what.make(this.#domicile);
      }),
    );
    if (box.made === undefined) {
      throw new Error("the scope did not run make at once");
    }
    what.kept.set(this, box.made);
    return box.made;
  }

  /** Ends every kept value's effects. */
  dispose(): void {
    for (const stop of this.#stops.splice(0)) {
      stop();
    }
  }
}

const [getRetained, setRetained, hasRetained] = createContext<Retained>();

export { setRetained };

/** The value `what` makes, one per shell, kept for as long as the shell runs. */
export const useRetained = <T extends object>(what: Retainable<T>): T => {
  if (!hasRetained()) {
    throw new Error("useRetained called outside a shell mounted with mountShell");
  }
  return getRetained().get(what);
};
