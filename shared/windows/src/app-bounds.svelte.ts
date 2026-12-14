/**
 * Where each native window shows, told to the compositor (domicile's
 * docs/architecture/WINDOW-COMPOSITING.md, "Hidden windows").
 *
 * A window any of which shows is told its whole box on the page, not the part
 * that shows: the compositor places its menus from the box's corner, enters it
 * on the screens the box reaches and gives it the scale of the one holding
 * most of it. A window none of which shows is told an empty box: its client
 * then draws about once a second, until it is told a box again.
 */

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { ClientWindow } from "@domicile-desktop/sdk/desktop/windows";

import type { Box } from "./columns";
import { frameTrace, quad } from "./frame-trace";

export type AppBoundsHost = {
  apps: () => readonly ClientWindow[];
  /** Where a window is drawn on the page, or undefined where none of it shows. */
  shownBox: (appId: string) => Box | undefined;
};

const HIDDEN: Box = { x: 0, y: 0, width: 0, height: 0 };

/** Whether two boxes share any area; touching edges share none. */
export const overlaps = (one: Box, other: Box): boolean =>
  one.x < other.x + other.width &&
  other.x < one.x + one.width &&
  one.y < other.y + other.height &&
  other.y < one.y + one.height;

/** Call while a component starts: it follows the windows with an effect. */
export const followAppBounds = (host: AppBoundsHost, { windows }: Domicile) => {
  // A new shell page starts with every window shown, so the first run tells
  // each window once; after that, only a change is sent.
  const told = new Map<string, string>();
  $effect(() => {
    const apps = host.apps();
    for (const { appId } of apps) {
      const box = host.shownBox(appId) ?? HIDDEN;
      const said = `${box.x} ${box.y} ${box.width} ${box.height}`;
      if (told.get(appId) !== said) {
        told.set(appId, said);
        frameTrace.event("bounds", { key: appId, box: quad(box) });
        windows.setBounds(appId, box);
      }
    }
    for (const appId of told.keys()) {
      if (!apps.some((window) => window.appId === appId)) {
        told.delete(appId);
      }
    }
  });
};
