import type { Windows } from "@domicile-desktop/sdk/desktop/windows";

import { frameTrace } from "./frame-trace";

/** How soon after a window closes a new one of the same app counts as its replacement. */
const REPLACED_WITHIN_MS = 1000;
/** How soon before a window closes a keyboard it lost still counts as its own. */
const LOST_AS_IT_CLOSED_MS = 100;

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
 *
 * A window that replaces one of the same app gets the keyboard only if the
 * one it replaces had it. Waydroid closes an Android app's window when the
 * shell hides it and opens a new one at once (measured on the FP4: three
 * windows in 0.3 s); focusing each new one threw the user back into the app.
 */
export const focusNewWindows = (windows: Windows, now: () => number = () => performance.now()): (() => void) => {
  let seen = new Map(windows.list.map((window) => [window.appId, window.desktopId]));
  let focusedBefore = windows.focused;
  // A window that closes may lose the keyboard just before the list says it
  // closed: it still had it then. One the user left had lost it long before.
  let lost: { appId: string; at: number } | undefined;
  // By desktop id: when a window of that app last closed, and whether it had the keyboard.
  const closed = new Map<string, { at: number; focused: boolean }>();
  const agents = (appId: string) => windows.list.find((window) => window.appId === appId)?.heldBy !== undefined;
  const stopChange = windows.on("change", () => {
    const open = new Map(windows.list.map((window) => [window.appId, window.desktopId]));
    const at = now();
    for (const [appId, desktopId] of seen) {
      if (!open.has(appId)) {
        const was = closed.get(desktopId);
        // A replacement that closes again carries the first one's keyboard on.
        const hadIt = appId === focusedBefore || (lost?.appId === appId && at - lost.at < LOST_AS_IT_CLOSED_MS);
        const focused = hadIt || (was !== undefined && at - was.at < REPLACED_WITHIN_MS && was.focused);
        closed.set(desktopId, { at, focused });
      }
    }
    for (const window of windows.list) {
      if (
        !seen.has(window.appId) &&
        !window.alreadyOpen &&
        window.parent === undefined &&
        window.heldBy === undefined
      ) {
        const replaced = closed.get(window.desktopId);
        const takes = replaced === undefined || at - replaced.at >= REPLACED_WITHIN_MS || replaced.focused;
        frameTrace.event("new-window", { key: window.appId, app: window.desktopId, takes });
        if (takes) {
          windows.focus(window.appId);
        }
      }
    }
    seen = open;
  });
  const stopFocus = windows.on("focuschange", () => {
    frameTrace.event("focused", { key: windows.focused ?? null });
    if (focusedBefore !== undefined && windows.focused !== focusedBefore) {
      lost = { appId: focusedBefore, at: now() };
    }
    focusedBefore = windows.focused;
  });
  const stopRequest = windows.on("focusrequest", (appId) => {
    frameTrace.event("focus-request", { key: appId, agents: agents(appId) });
    if (!agents(appId)) {
      windows.focus(appId);
    }
  });
  return () => {
    stopChange();
    stopFocus();
    stopRequest();
  };
};
