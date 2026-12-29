import { expect, test } from "bun:test";
import { join } from "node:path";

// Text takes its size from Root's tokens (--ui-text-small, --ui-text,
// --ui-text-title, --ui-text-heading, --ui-text-display), so a phone gets its
// own sizes. From 32px up a size draws a picture, such as the home clock, and
// stays a number.
const ROOT = join(import.meta.dir, "../../..");
const SMALL_PX = /font(?:-size)?:[^;"\n]*?(?<![\d.])(\d+(?:\.\d+)?)px/g;

// Files not moved onto the tokens yet. Each one leaves the list as it moves;
// the test fails on a file listed here that has no px size left.
const NOT_MOVED = new Set([
  "desktop/shell/src/Navigate.svelte",
  "mobile/apps/camera/src/Camera.svelte",
  "mobile/apps/messages/src/Messages.svelte",
  "mobile/apps/nfc/src/Nfc.svelte",
  "mobile/apps/nfc/src/Viewfinder.svelte",
  "mobile/apps/phone/src/Phone.svelte",
  "mobile/shell/src/AppTile.svelte",
  "mobile/shell/src/Brightness.svelte",
  "mobile/shell/src/DisplaySize.svelte",
  "mobile/shell/src/DoNotDisturb.svelte",
  "mobile/shell/src/DrawerSheet.svelte",
  "mobile/shell/src/ExtensionsSheet.svelte",
  "mobile/shell/src/Flashlight.svelte",
  "mobile/shell/src/Home.svelte",
  "mobile/shell/src/LockCall.svelte",
  "mobile/shell/src/Mobile.svelte",
  "mobile/shell/src/Phone.svelte",
  "mobile/shell/src/PowerBank.svelte",
  "mobile/shell/src/PowerSheet.svelte",
  "mobile/shell/src/Power.svelte",
  "mobile/shell/src/Recents.svelte",
  "mobile/shell/src/settings/SettingRow.svelte",
  "mobile/shell/src/settings/Settings.svelte",
  "mobile/shell/src/Shade.svelte",
  "mobile/shell/src/StatusIcons.svelte",
  "mobile/shell/src/T9.svelte",
  "mobile/shell/src/TouchpadTile.svelte",
  "shared/bar-agents/src/Agents.svelte",
  "shared/bar-battery/src/DevicesPanel.svelte",
  "shared/bar-battery/src/LockBatteryView.svelte",
  "shared/bar-bluetooth/src/BluetoothPanel.svelte",
  "shared/bar-cast/src/Cast.svelte",
  "shared/bar-downloads/src/Downloads.svelte",
  "shared/bar-drives/src/DrivesPanel.svelte",
  "shared/bar-drives/src/Drives.svelte",
  "shared/bar-extensions/src/Extensions.svelte",
  "shared/bar-keymap/src/FieldKeymap.svelte",
  "shared/bar-media/src/MediaPanel.svelte",
  "shared/bar-monitor/src/Meter.svelte",
  "shared/bar-monitor/src/Plot.svelte",
  "shared/bar-network/src/CaptivePortal.svelte",
  "shared/bar-network/src/Details.svelte",
  "shared/bar-network/src/NetworkPanel.svelte",
  "shared/bar-network/src/WifiSection.svelte",
  "shared/bar-network/src/WireGuardSection.svelte",
  "shared/bar-notifications/src/Card.svelte",
  "shared/bar-notifications/src/Notifications.svelte",
  "shared/bar-power/src/Power.svelte",
  "shared/bar/src/BarPanel.svelte",
  "shared/bar/src/Bar.svelte",
  "shared/bar/src/ChangeToast.svelte",
  "shared/bar-tray/src/TrayPanel.svelte",
  "shared/bar-volume/src/Mixer.svelte",
  "shared/bar-volume/src/Volume.svelte",
  "shared/browser/src/AppMenuBar.svelte",
  "shared/browser/src/BrowserWindow.svelte",
  "shared/browser/src/Find.svelte",
  "shared/browser/src/History.svelte",
  "shared/browser/src/PageAsk.svelte",
  "shared/browser/src/PageButtons.svelte",
  "shared/browser/src/PageHints.svelte",
  "shared/browser/src/PagePicker.svelte",
  "shared/browser/src/PageProblem.svelte",
  "shared/browser/src/Permission.svelte",
  "shared/greeter/src/Greeter.svelte",
  "shared/keybinds/src/Explorer.svelte",
  "shared/launcher/src/Launcher.svelte",
  "shared/lock/src/ClockFace.svelte",
  "shared/lock/src/Lock.svelte",
  "shared/lock/src/PinPad.svelte",
  "shared/lock/src/SecretField.svelte",
  "shared/media/src/Media.svelte",
  "shared/menu/src/Menu.svelte",
  "shared/patchbay/src/Patchbay.svelte",
  "shared/pip/src/Video.svelte",
  "shared/portals/src/FileChooser.svelte",
  "shared/portals/src/Frame.svelte",
  "shared/portals/src/Frozen.svelte",
  "shared/portals/src/ScreenCast.svelte",
  "shared/screen-keyboard/src/ScreenKeyboard.svelte",
  "shared/theme/src/Modal.svelte",
  "shared/windows/src/Sleeper.svelte",
  "shared/windows/src/TabStrip.svelte",
]);

const textSizes = async (): Promise<Map<string, string[]>> => {
  const found = new Map<string, string[]>();
  for await (const path of new Bun.Glob("{desktop,extensions,mobile,shared}/**/src/**/*.{svelte,ts}").scan({
    cwd: ROOT,
  })) {
    if (path.includes("node_modules") || path.endsWith(".test.ts")) continue;
    const text = await Bun.file(join(ROOT, path)).text();
    const sizes = [...text.matchAll(SMALL_PX)].map(([, px]) => px!).filter((px) => Number(px) < 32);
    if (sizes.length > 0) found.set(path, sizes);
  }
  return found;
};

test("text below 32px takes its size from a theme token", async () => {
  const fixed = [...(await textSizes())]
    .filter(([path]) => !NOT_MOVED.has(path))
    .map(([path, sizes]) => `${path}: ${sizes.join(", ")}px`);
  expect(fixed).toEqual([]);
});

test("every file not moved yet still has a px size, so the list only shrinks", async () => {
  const sized = await textSizes();
  expect([...NOT_MOVED].filter((path) => !sized.has(path))).toEqual([]);
});

test("the size rule sees a px size in `font` and `font-size`", () => {
  const sizes = (css: string) => [...css.matchAll(SMALL_PX)].map(([, px]) => px);
  expect(sizes("font-size: 13px;")).toEqual(["13"]);
  expect(sizes("font: 600 12.5px var(--ui-font);")).toEqual(["12.5"]);
  expect(sizes("font-size: var(--ui-text);")).toEqual([]);
});
