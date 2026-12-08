/**
 * Phone on a FakeModem with files in memory: nothing dials and nothing is
 * written. A dialled call rings and is answered after a few seconds;
 * Cilla calls in eight seconds after start.
 */
import { demo } from "@domicile-svelte/modem";
import { mount } from "svelte";

import { Dialer } from "./dialer.svelte";
import Phone from "./Phone.svelte";

export const main = (root: HTMLElement): void => {
  const { modem, files, numbers } = demo();
  mount(Phone, { target: root, props: { dialer: new Dialer({ bus: modem, files }) } });
  setTimeout(() => modem.ring(numbers.CILLA), 8000);
};
