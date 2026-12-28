/**
 * Messages on a FakeModem with files in memory: the same app, with nothing
 * sent and nothing written. A text comes in from Cilla after five seconds.
 */
import { demo } from "@domicile-svelte/modem";
import { after, mountApp } from "@domicile-svelte/svelte";

import { Inbox } from "./inbox.svelte";
import Messages from "./Messages.svelte";

export const main = (root: HTMLElement): void => {
  const { modem, files, numbers } = demo();
  mountApp(Messages, root, { inbox: new Inbox({ bus: modem, files }) });
  after(5000, () => modem.receive(numbers.CILLA, "Call me when you see this 📞"));
};
