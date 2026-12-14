/**
 * What windows ask to be, and what they are told they are. A native window
 * asks through the compositor and an Electron app's page through its
 * `wants…` attributes; none of it happens until the shell says so, and each
 * is told the states it is in.
 */

import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { ClientWindow } from "@domicile-desktop/sdk/desktop/windows";
import { WindowRequestKind, WindowState } from "@domicile-desktop/sdk/window-state";
import { failed, fromListening } from "@domicile-svelte/svelte";
import { untrack } from "svelte";

import { askedOf, NO_WANTS, type Wants } from "./wishes";

export type WindowStatesHost = {
  apps: () => readonly ClientWindow[];
  pages: () => readonly Page[] | undefined;
  keyOf: (page: Page) => string;
  isFullscreen: (key: string) => boolean;
  isMaximized: (key: string) => boolean;
  isParked: (key: string) => boolean;
  setFullscreen: (key: string, on: boolean) => void;
  setMaximized: (key: string, on: boolean) => void;
  minimize: (key: string) => void;
  /** Brings a parked window back. */
  show: (key: string) => void;
};

// A tiling shell's windows are tiled on every side.
const TILED = [WindowState.TiledLeft, WindowState.TiledRight, WindowState.TiledTop, WindowState.TiledBottom];

/** Call while a component starts: it follows the windows with effects. */
export const followWindowStates = (host: WindowStatesHost, { browser, windows }: Domicile) => {
  $effect(() =>
    fromListening(
      () => windows.requests(),
      "what windows ask",
    )((request) => {
      const { appId } = request;
      switch (request.kind) {
        case WindowRequestKind.Fullscreen:
        case WindowRequestKind.Unfullscreen:
          return host.setFullscreen(appId, request.kind === WindowRequestKind.Fullscreen);
        case WindowRequestKind.Maximize:
        case WindowRequestKind.Unmaximize:
          return host.setMaximized(appId, request.kind === WindowRequestKind.Maximize);
        case WindowRequestKind.Minimize:
          return host.minimize(appId);
        default:
          return undefined;
      }
    }),
  );

  const told = new Map<string, string>();
  $effect(() => {
    const apps = host.apps();
    for (const { appId } of apps) {
      const states = [
        ...TILED,
        ...(host.isMaximized(appId) ? [WindowState.Maximized] : []),
        ...(host.isFullscreen(appId) ? [WindowState.Fullscreen] : []),
      ];
      const said = states.join();
      if (told.get(appId) !== said) {
        told.set(appId, said);
        windows
          .setStates(appId, states)
          .then((set) => set.match({ Ok: () => undefined, Err: failed("[windows] states of", appId) }))
          .catch(failed("[windows] states of", appId));
      }
    }
    for (const appId of told.keys()) {
      if (!apps.some((window) => window.appId === appId)) {
        told.delete(appId);
      }
    }
  });

  // An Electron app's wishes, acted on as they change.
  const wishes = new Map<string, Wants>();
  $effect(() => {
    for (const page of host.pages() ?? []) {
      const key = host.keyOf(page);
      const was = wishes.get(key) ?? NO_WANTS;
      const now = { fullscreen: page.wantsFullscreen, maximized: page.wantsMaximized, minimized: page.wantsMinimized };
      wishes.set(key, now);
      untrack(() => {
        const is = {
          fullscreen: host.isFullscreen(key),
          maximized: host.isMaximized(key),
          minimized: host.isParked(key),
        };
        const asked = askedOf(was, now, is);
        if (asked.fullscreen !== undefined) {
          host.setFullscreen(key, asked.fullscreen);
        }
        if (asked.maximized !== undefined) {
          host.setMaximized(key, asked.maximized);
        }
        if (asked.minimized === true) {
          host.minimize(key);
        } else if (asked.minimized === false) {
          host.show(key);
        }
      });
    }
  });

  $effect(() => {
    for (const page of host.pages() ?? []) {
      const key = host.keyOf(page);
      browser.setWindowState(page.id, {
        fullscreen: host.isFullscreen(key),
        maximized: host.isMaximized(key),
        minimized: host.isParked(key),
      });
    }
  });
};
