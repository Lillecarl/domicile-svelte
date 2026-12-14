/**
 * Messages on a FakeModem with files in memory: the same app, with nothing
 * sent and nothing written. A text comes in from Cilla after five seconds.
 */
import { demo } from "@domicile-svelte/modem";
import { after } from "@domicile-svelte/svelte";
import { mount } from "svelte";

import { Inbox } from "./inbox.svelte";
import Messages from "./Messages.svelte";

export const main = (root: HTMLElement): void => {
  const { modem, files, numbers } = demo();
  mount(Messages, { target: root, props: { inbox: new Inbox({ bus: modem, files }) } });
  after(5000, () => modem.receive(numbers.CILLA, "Call me when you see this 📞"));
};
