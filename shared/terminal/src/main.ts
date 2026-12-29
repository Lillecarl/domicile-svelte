import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import xtermCss from "@xterm/xterm/css/xterm.css?inline";
import { followShellTokens } from "@domicile-svelte/theme";
import { mount } from "svelte";

import Terminal from "./Terminal.svelte";

export const main = (root: HTMLElement, domicile: AppDomicile): void => {
  // An app module has no <link> for a stylesheet: xterm's goes in as text.
  const style = document.createElement("style");
  style.textContent = xtermCss;
  document.head.append(style);
  followShellTokens(domicile);
  mount(Terminal, {
    target: root,
    props: { start: (argv, options) => domicile.processes.terminal(argv, options) },
  });
};
