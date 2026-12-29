import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { applyPreferences, followPreferences, mountApp } from "@domicile-svelte/svelte";
import { followShellTokens } from "@domicile-svelte/theme";

import Camera from "./Camera.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  followPreferences(domicile.files, (preferences) => applyPreferences(document.documentElement, preferences));
  followShellTokens(domicile);
  mountApp(Camera, root, { files: domicile.files, dbus: domicile.dbus });
};
