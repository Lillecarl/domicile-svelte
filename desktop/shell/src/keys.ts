/**
 * The shell's key bindings: each chord, what it does in words, and what it
 * runs. The explorer (Meta+Shift+space) lists them by group.
 */

import type { Result } from "@cprussin/option-result";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { InhibitorAction } from "@domicile-desktop/sdk/inhibitor-action";
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { Binding } from "@domicile-svelte/keybinds";
import type { Scrolling } from "@domicile-svelte/windows";

export type Layout = ReturnType<typeof Scrolling>;

/** What the bindings act on. */
export type KeyDesk = {
  domicile: Domicile;
  layout: () => Layout | undefined;
  openApps: () => void;
  findWindow: () => void;
  clipboard: () => void;
  toggleExplorer: () => void;
  keymap: () => { next: () => void } | undefined;
  volume: () => { up: () => void; down: () => void; mute: () => void; micMute: () => void } | undefined;
  media: () => { playPause: () => void; next: () => void; previous: () => void } | undefined;
};

/** Logs what `asked` fails with, unless it was canceled. */
export const logged = <T extends NonNullable<unknown>>(what: string, asked: Promise<Result<T, SystemError>>) => {
  asked
    .then((answered) =>
      answered.match({
        Ok: () => undefined,
        Err: (error) => {
          if (error.kind !== SystemErrorKind.Canceled) {
            console.error("[shell]", what, error);
          }
        },
      }),
    )
    .catch((error: unknown) => console.error("[shell]", what, error));
};

export const keysOf = (desk: KeyDesk): Binding[] => {
  const { domicile, layout } = desk;
  const launch = (argv: string[]) => () => domicile.processes.launch(argv);
  return [
    { chord: "Meta+Return", group: "Apps", label: "Terminal", run: launch(["kitty"]) },
    { chord: "Meta+b", group: "Apps", label: "New browser window", run: () => domicile.browser.open("about:blank") },
    { chord: "Meta+e", group: "Apps", label: "Files", run: () => layout()?.openOwn("files", "", "Files") },
    {
      chord: "Meta+Shift+b",
      group: "Apps",
      label: "New private browser window",
      run: () => domicile.browser.openPrivate("about:blank"),
    },
    {
      chord: "Meta+d",
      group: "Apps",
      label: "Run an app, or open a file or an address",
      run: desk.openApps,
    },
    {
      chord: "Meta+Tab",
      group: "Windows",
      label: "Find a window",
      run: desk.findWindow,
    },
    { chord: "Meta+v", group: "Apps", label: "Clipboard history", run: desk.clipboard },
    { chord: "Meta+q", group: "Windows", label: "Close the window", run: () => layout()?.close() },
    { chord: "Meta+p", group: "Windows", label: "Park the window", run: () => layout()?.park() },
    { chord: "Meta+r", group: "Windows", label: "Cycle the column's width", run: () => layout()?.cycleWidth() },
    { chord: "Meta+f", group: "Windows", label: "Maximize", run: () => layout()?.maximize() },
    { chord: "Meta+Shift+F", group: "Windows", label: "Fullscreen", run: () => layout()?.toggleFullscreen() },
    { chord: "Meta+Shift+Tab", group: "Windows", label: "Float or tile", run: () => layout()?.toggleFloating() },
    { chord: "Meta+c", group: "Windows", label: "Center the column", run: () => layout()?.center() },
    {
      chord: "Meta+comma",
      group: "Windows",
      label: "Take the next window into the column",
      run: () => layout()?.consume(),
    },
    {
      chord: "Meta+period",
      group: "Windows",
      label: "Put the window in a column of its own",
      run: () => layout()?.expel(),
    },
    {
      chord: "Meta+bracketleft",
      group: "Windows",
      label: "Into or out of the column on the left",
      run: () => layout()?.consumeOrExpel("left"),
    },
    {
      chord: "Meta+bracketright",
      group: "Windows",
      label: "Into or out of the column on the right",
      run: () => layout()?.consumeOrExpel("right"),
    },
    { chord: "Meta+t", group: "Stacks", label: "New browser tab in the stack", run: () => layout()?.newTab() },
    // The column keys above with Shift, for stacks.
    {
      chord: "Meta+Shift+comma",
      group: "Stacks",
      label: "Take the next window into the stack",
      run: () => layout()?.pullIntoStack(),
    },
    {
      chord: "Meta+Shift+period",
      group: "Stacks",
      label: "Put the tab in a cell of its own",
      run: () => layout()?.unstack(),
    },
    {
      chord: "Meta+Shift+bracketleft",
      group: "Stacks",
      label: "Into or out of the stack on the left",
      run: () => layout()?.stackOrUnstack("left"),
    },
    {
      chord: "Meta+Shift+bracketright",
      group: "Stacks",
      label: "Into or out of the stack on the right",
      run: () => layout()?.stackOrUnstack("right"),
    },
    ...(
      [
        ["h", "Left", "previous"],
        ["l", "Right", "next"],
      ] as const
    ).flatMap(([letter, arrow, side]): Binding[] => [
      {
        chord: `Meta+Ctrl+${letter}`,
        group: "Stacks",
        label: `Focus the ${side} tab`,
        run: () => layout()?.focusTab(side),
      },
      {
        chord: `Meta+Ctrl+${arrow}`,
        group: "Stacks",
        label: `Focus the ${side} tab`,
        run: () => layout()?.focusTab(side),
      },
      {
        chord: `Meta+Ctrl+Shift+${letter.toUpperCase()}`,
        group: "Stacks",
        label: `Move the tab to the ${side} place`,
        run: () => layout()?.moveTab(side),
      },
    ]),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((number): Binding => ({
      chord: `Meta+Alt+${number}`,
      group: "Stacks",
      label: number === 9 ? "Focus the last tab" : `Focus tab ${number}`,
      run: () => layout()?.focusNthTab(number === 9 ? Infinity : number),
    })),
    // Go, carry and join, on hjkl and the arrows. See
    // shared/windows/README.md for what each does at an edge, and why.
    ...(
      [
        ["h", "Left", "left"],
        ["j", "Down", "down"],
        ["k", "Up", "up"],
        ["l", "Right", "right"],
      ] as const
    ).flatMap(([letter, arrow, way]): Binding[] =>
      [letter, arrow].flatMap((key): Binding[] => [
        { chord: `Meta+${key}`, group: "Focus", label: `Go ${way}`, run: () => layout()?.go(way) },
        {
          chord: `Meta+Shift+${key.length === 1 ? key.toUpperCase() : key}`,
          group: "Move",
          label: `Carry the window ${way}`,
          run: () => layout()?.carry(way),
        },
        {
          chord: `Meta+Alt+${key}`,
          group: "Move",
          label: `Join the window to the one ${way}`,
          run: () => layout()?.join(way),
        },
      ]),
    ),
    { chord: "Meta+Home", group: "Focus", label: "Focus the first column", run: () => layout()?.moveToEdge("first") },
    { chord: "Meta+End", group: "Focus", label: "Focus the last column", run: () => layout()?.moveToEdge("last") },
    { chord: "Meta+o", group: "Focus", label: "Overview", run: () => layout()?.toggleOverview() },
    // In the overview, Meta+Return is Return: a hand still on Meta as it
    // presses Return to choose a window must not open a terminal.
    {
      chord: "Meta+Return",
      table: "overview",
      group: "Focus",
      label: "Choose the window (in the overview)",
      run: () => layout()?.setOverview(false),
    },
    {
      chord: "Meta+Ctrl+Home",
      group: "Move",
      label: "Move the column first",
      run: () => layout()?.moveColumn("first"),
    },
    { chord: "Meta+Ctrl+End", group: "Move", label: "Move the column last", run: () => layout()?.moveColumn("last") },
    { chord: "Meta+u", group: "Workspaces", label: "Workspace below", run: () => layout()?.focusWorkspace("down") },
    { chord: "Meta+i", group: "Workspaces", label: "Workspace above", run: () => layout()?.focusWorkspace("up") },
    {
      chord: "Meta+Shift+U",
      group: "Workspaces",
      label: "Move the column to the workspace below",
      run: () => layout()?.moveToWorkspace("down"),
    },
    {
      chord: "Meta+Shift+I",
      group: "Workspaces",
      label: "Move the column to the workspace above, or a new first one",
      run: () => layout()?.moveToWorkspace("up"),
    },
    {
      chord: "Alt+Tab",
      group: "Workspaces",
      label: "The workspace before",
      run: () => layout()?.focusWorkspace("previous"),
    },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((number): Binding[] => [
      {
        chord: `Meta+${number}`,
        group: "Workspaces",
        label: `Workspace ${number}`,
        run: () => layout()?.focusWorkspace(number),
      },
      {
        chord: `Meta+Ctrl+${number}`,
        group: "Workspaces",
        label: `Move the window to workspace ${number}`,
        run: () => layout()?.moveToWorkspace(number),
      },
    ]),
    { chord: "Meta+space", group: "Desktop", label: "Next keyboard layout", run: () => desk.keymap()?.next() },
    { chord: "Meta+Shift+space", group: "Desktop", label: "These keybindings", run: desk.toggleExplorer },
    {
      chord: "Meta+Escape",
      group: "Desktop",
      label: "Take the shortcuts back from a VM or remote desktop window, or give them back",
      whileInhibited: true,
      run: () =>
        logged("switching the shortcuts inhibitor", domicile.keyboard.switchShortcutsInhibitor(InhibitorAction.Toggle)),
    },
    // swaylock's key under niri.
    { chord: "Ctrl+Alt+Delete", group: "Desktop", label: "Lock", run: () => domicile.session.lock() },
    {
      chord: "Meta+Shift+P",
      group: "Desktop",
      label: "Turn the monitors off",
      run: () => logged("turning the monitors off", domicile.displays.sleep()),
    },
    {
      chord: "Print",
      group: "Desktop",
      label: "Screenshot",
      run: () => logged("screenshot", domicile.capture.screenshot()),
    },
    {
      chord: "Shift+Print",
      group: "Desktop",
      label: "Record the screen",
      run: () => logged("recording", domicile.capture.screenRecord()),
    },
    { chord: "XF86AudioRaiseVolume", group: "Media", label: "Volume up", run: () => desk.volume()?.up() },
    { chord: "XF86AudioLowerVolume", group: "Media", label: "Volume down", run: () => desk.volume()?.down() },
    { chord: "XF86AudioMute", group: "Media", label: "Mute the output", run: () => desk.volume()?.mute() },
    { chord: "XF86AudioMicMute", group: "Media", label: "Mute the microphone", run: () => desk.volume()?.micMute() },
    { chord: "XF86AudioPlay", group: "Media", label: "Play or pause", run: () => desk.media()?.playPause() },
    { chord: "XF86AudioPause", group: "Media", label: "Play or pause", run: () => desk.media()?.playPause() },
    { chord: "XF86AudioNext", group: "Media", label: "Next track", run: () => desk.media()?.next() },
    { chord: "XF86AudioPrev", group: "Media", label: "Previous track", run: () => desk.media()?.previous() },
    // croshome installs `domicile-quit`: SIGTERM to the launcher.
    { chord: "Meta+Shift+E", group: "Desktop", label: "Quit the desktop", run: launch(["domicile-quit"]) },
  ];
};
