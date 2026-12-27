import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { mount } from "svelte";

import Nfc from "./Nfc.svelte";
import { plugdReader } from "./reader";
import { Scanner } from "./scanner.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  mount(Nfc, { target: root, props: { scanner: new Scanner(plugdReader(domicile.dbus)) } });
};
