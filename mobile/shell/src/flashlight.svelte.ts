import type { Domicile } from "@domicile-desktop/sdk/shell";
import { sysfsLine } from "@domicile-desktop/sdk/sysfs";
import { Latest, failed } from "@domicile-svelte/svelte";

export type Flashlight = {
  readonly on: boolean;
  /** Whether the device has a flash LED; false until `read` finds one. */
  readonly present: boolean;
  /** Reads the LEDs again, for a change made outside the shell. */
  read: () => void;
  toggle: () => void;
};

const FLASH_LEDS = ["/sys/class/leds/white:flash", "/sys/class/leds/yellow:flash"];

/** The camera's flash LEDs, on or off, each at its full brightness, for the quick-settings tile and a key combination alike. */
export const flashlight = (domicile: Domicile, leds: readonly string[] = FLASH_LEDS): Flashlight => {
  // Each LED's full brightness; empty where the device has none.
  let full = $state.raw<readonly { led: string; max: string }[]>([]);
  let on = $state(false);

  const fail = (what: string) => failed(`[flashlight] ${what}`);

  // A file's line; empty for a missing file or one it could not read.
  const line = async (path: string) => (await sysfsLine(domicile, path)).mapOr("", (read) => read.unwrapOr(""));

  // A toggle before the read answers wins over what the read found.
  const reads = new Latest();
  const read = () => {
    const current = reads.take();
    void Promise.all(
      leds.map(async (led) => {
        const max = await line(`${led}/max_brightness`);
        const now = await line(`${led}/brightness`);
        return max === "" ? undefined : { led, max, lit: now !== "" && now !== "0" };
      }),
    )
      .then((found) => {
        const present = found.filter((each) => each !== undefined);
        full = present.map(({ led, max }) => ({ led, max }));
        if (current()) {
          on = present.some(({ lit }) => lit);
        }
      })
      .catch(fail("read"));
  };

  const toggle = () => {
    reads.take();
    const next = !on;
    on = next;
    for (const { led, max } of full) {
      domicile.files
        .write(`${led}/brightness`, next ? max : "0", { atomic: false })
        .then((result) => result.match({ Ok: () => undefined, Err: fail(`write ${led}`) }))
        .catch(fail(`write ${led}`));
    }
  };

  return {
    get on() {
      return on;
    },
    get present() {
      return full.length > 0;
    },
    read,
    toggle,
  };
};
