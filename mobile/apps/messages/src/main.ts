import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { applyPreferences, followPreferences, mountApp } from "@domicile-svelte/svelte";
import { followShellTokens } from "@domicile-svelte/theme";

import { Inbox } from "./inbox.svelte";
import Messages from "./Messages.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  followPreferences(domicile.files, (preferences) => applyPreferences(document.documentElement, preferences));
  followShellTokens(domicile);
  mountApp(Messages, root, { inbox: new Inbox({ bus: domicile.dbus, files: domicile.files }) });
};
