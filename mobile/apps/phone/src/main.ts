import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { mount } from "svelte";

import { Dialer } from "./dialer.svelte";
import Phone from "./Phone.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  mount(Phone, { target: root, props: { dialer: new Dialer({ bus: domicile.dbus, files: domicile.files }) } });
};
