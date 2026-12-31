/**
 * Phone on a FakeModem with files in memory: nothing dials and nothing is
 * written. A dialled call rings and is answered after a few seconds;
 * Cilla calls in eight seconds after start.
 */
import { demo } from "@domicile-svelte/modem";
import { after, mountApp } from "@domicile-svelte/svelte";

import { Dialer } from "./dialer.svelte";
import { FakeSound } from "./fake-sound";
import Phone from "./Phone.svelte";

export const main = (root: HTMLElement): void => {
  const { modem, files, numbers } = demo();
  mountApp(Phone, root, { dialer: new Dialer({ bus: modem, files, sound: new FakeSound() }) });
  after(8000, () => modem.ring(numbers.CILLA));
};
