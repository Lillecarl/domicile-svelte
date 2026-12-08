import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { mount } from "svelte";

import { Inbox } from "./inbox.svelte";
import Messages from "./Messages.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  mount(Messages, { target: root, props: { inbox: new Inbox({ bus: domicile.dbus, files: domicile.files }) } });
};
