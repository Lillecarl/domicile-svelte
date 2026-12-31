import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { soundServer } from "@domicile-desktop/system-audio/sound-server";
import { applyPreferences, followPreferences, mountApp } from "@domicile-svelte/svelte";
import { followShellTokens } from "@domicile-svelte/theme";

import { Dialer } from "./dialer.svelte";
import Phone from "./Phone.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  followPreferences(domicile.files, (preferences) => applyPreferences(document.documentElement, preferences));
  followShellTokens(domicile);
  mountApp(Phone, root, {
    dialer: new Dialer({ bus: domicile.dbus, files: domicile.files, sound: soundServer(domicile) }),
  });
};
