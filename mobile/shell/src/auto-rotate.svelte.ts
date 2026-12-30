import type { Domicile } from "@domicile-desktop/sdk/shell";
import { acrossLocks, describe, failed, listen, type Timers } from "@domicile-svelte/svelte";
import { untrack } from "svelte";

import {
  readRotation,
  type Rotation,
  rotationJson,
  TRANSFORMS,
  type Turn,
  turnOf,
  watchAccelerometer,
  watchPosition,
} from "./rotation";

/** Where the toggle and the last turn are kept. */
export const ROTATION = "phone.rotation";

/** How long the phone keeps a new position before the screen turns: a hand that passes through one turns nothing. */
export const SETTLE_MS = 300;

export type AutoRotate = {
  /** Whether the screen follows the phone. */
  readonly on: boolean;
  /** Whether the phone has an accelerometer; false until the sensor service says so. */
  readonly present: boolean;
  /** Follows the phone, or keeps the screen as it is turned now. */
  toggle: () => void;
};

/**
 * Turns the screen with the phone, while someone uses it and the toggle is on.
 * A locked desk refuses to turn its screen, so a locked phone stays as it is.
 */
export const autoRotate = (
  domicile: Pick<Domicile, "dbus" | "processes" | "session">,
  timers: Pick<Timers, "after">,
  /** The phone's screen, as the desktop lists it; undefined before it does. */
  screen: () => { readonly name: string; readonly transform: string } | undefined,
  /** Whether the phone is lit and unlocked. */
  inUse: () => boolean,
): AutoRotate => {
  let rotation = $state.raw(readRotation(localStorage.getItem(ROTATION)));
  const keep = (next: Rotation) => {
    rotation = next;
    localStorage.setItem(ROTATION, rotationJson(next));
  };

  const accelerometer = listen(acrossLocks(domicile.session, watchAccelerometer(domicile.dbus)));
  const present = $derived(accelerometer.current === true);
  const position = listen(watchPosition(domicile.dbus));

  const following = $derived(present && rotation.on && inUse());
  $effect(() => {
    const turn = following ? turnOf(position.current) : undefined;
    if (turn !== undefined && turn !== rotation.turn) {
      return timers.after(SETTLE_MS, () => keep({ ...rotation, turn }));
    }
  });

  const fail = failed("[rotation] turning the screen");
  // What the screen was last told: a turn made by hand, from the command line, stands.
  let told: Turn | undefined;
  let turning = Promise.resolve();
  const turnTo = async (name: string, turn: Turn) => {
    const ran = await domicile.processes.run(["domicile", "configure-display", name, "transform", turn]);
    const error = ran.match({ Ok: ({ code, stderr }) => (code === 0 ? undefined : stderr), Err: describe });
    if (error !== undefined) {
      told = undefined;
      fail(error);
    }
  };
  // Also once at start, for the kept turn: the desktop starts with an upright screen.
  $effect(() => {
    const { turn } = rotation;
    const name = screen()?.name;
    if (!present || !inUse() || name === undefined || turn === undefined || turn === told) {
      return;
    }
    const first = told === undefined;
    told = turn;
    if (first && untrack(screen)?.transform === TRANSFORMS[turn]) {
      return;
    }
    turning = turning.then(() => turnTo(name, turn)).catch(fail);
  });

  return {
    get on() {
      return rotation.on;
    },
    get present() {
      return present;
    },
    toggle: () => keep({ ...rotation, on: !rotation.on }),
  };
};
