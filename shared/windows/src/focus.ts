import type { Windows } from "@domicile-desktop/sdk/desktop/windows";

/**
 * Gives the keyboard to each top-level window as it opens, and to a window
 * that asks for it (xdg-activation). Returns a function that stops.
 *
 * Windows open before the page started are left alone, so reloading the shell
 * does not move the focus: the compositor tells a new page of each again, one
 * by one after it starts, marked `alreadyOpen`. Menus and tooltips have a
 * parent and are never focused. A
 * window an agent holds, as one an agent started does, is the agent's: the
 * user's keyboard there would take the user to the agent's workspace.
 */
export const focusNewWindows = (windows: Windows): (() => void) => {
  const seen = new Set(windows.list.map((window) => window.appId));
  const agents = (appId: string) => windows.list.find((window) => window.appId === appId)?.heldBy !== undefined;
  const stopChange = windows.on("change", () => {
    const open = new Set(windows.list.map((window) => window.appId));
    for (const window of windows.list) {
      if (
        !seen.has(window.appId) &&
        !window.alreadyOpen &&
        window.parent === undefined &&
        window.heldBy === undefined
      ) {
        windows.focus(window.appId);
      }
    }
    seen.clear();
    for (const appId of open) {
      seen.add(appId);
    }
  });
  const stopRequest = windows.on("focusrequest", (appId) => {
    if (!agents(appId)) {
      windows.focus(appId);
    }
  });
  return () => {
    stopChange();
    stopRequest();
  };
};
