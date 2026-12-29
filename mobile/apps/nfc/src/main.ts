import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { applyPreferences, followPreferences, mountApp } from "@domicile-svelte/svelte";
import { followShellTokens } from "@domicile-svelte/theme";

import { plugdEmrtd } from "./emrtd";
import { Identity } from "./identity.svelte";
import Nfc from "./Nfc.svelte";
import { plugdReader } from "./reader";
import { Scanner } from "./scanner.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  followPreferences(domicile.files, (preferences) => applyPreferences(document.documentElement, preferences));
  followShellTokens(domicile);
  mountApp(Nfc, root, {
    scanner: new Scanner(plugdReader(domicile.dbus)),
    identity: new Identity(plugdEmrtd(domicile.dbus)),
  });
};
