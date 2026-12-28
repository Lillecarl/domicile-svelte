import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { holdAwake, retainable } from "@domicile-svelte/svelte";

/** A hold's switch: holds when `release` is unset, else lets go. Returns the new release. */
export const flip = (release: (() => void) | undefined, hold: () => () => void): (() => void) | undefined => {
  if (release === undefined) {
    return hold();
  }
  release();
  return undefined;
};

/** Whether the user keeps the screens on; one per shell, through {@link stayAwake}. */
export class StayAwake {
  on = $state(false);
  #release: (() => void) | undefined;
  readonly #hold: () => () => void;

  constructor(dbus: Pick<Dbus, "call">, reason: string) {
    this.#hold = () => holdAwake(dbus, reason);
    $effect(() => () => this.#release?.());
  }

  toggle = (): void => {
    this.#release = flip(this.#release, this.#hold);
    this.on = this.#release !== undefined;
  };
}

/** The shell's one StayAwake: every switch shows and flips the same hold. */
export const stayAwake = retainable((domicile) => new StayAwake(domicile.dbus, "Kept awake by the user"));
