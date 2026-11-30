<script lang="ts">
  import { Err, Ok, type Result } from "@cprussin/option-result";
  import { readOptions, watchShellOptions } from "@domicile-desktop/sdk/options";
  import type { CommandRan, ShellCommand } from "@domicile-desktop/sdk/shell-command";
  import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
  import { Bar } from "@domicile-svelte/bar";
  import Cast from "@domicile-svelte/bar-cast";
  import Clock from "@domicile-svelte/bar-clock";
  import Downloads from "@domicile-svelte/bar-downloads";
  import Extensions from "@domicile-svelte/bar-extensions";
  import Idle from "@domicile-svelte/bar-idle";
  import Keymap from "@domicile-svelte/bar-keymap";
  import Monitor from "@domicile-svelte/bar-monitor";
  import NightLight from "@domicile-svelte/bar-night-light";
  import Notifications from "@domicile-svelte/bar-notifications";
  import Tray from "@domicile-svelte/bar-tray";
  import Volume from "@domicile-svelte/bar-volume";
  import Bluetooth from "@domicile-svelte/bar-bluetooth";
  import Network from "@domicile-svelte/bar-network";
  import CaptivePortal from "@domicile-svelte/bar-network/captive-portal";
  import Drives from "@domicile-svelte/bar-drives";
  import WindowTitle from "@domicile-svelte/bar-window-title";
  import Workspaces from "@domicile-svelte/bar-workspaces";
  import { Files } from "@domicile-svelte/files";
  import { type Binding, Explorer } from "@domicile-svelte/keybinds";
  import { filesSource, installedSource, Launcher, matching, type Source, typedPath } from "@domicile-svelte/launcher";
  import { Lock } from "@domicile-svelte/lock";
  import PictureInPicture from "@domicile-svelte/pip";
  import { Agents, Capturing, picture, Portals } from "@domicile-svelte/portals";
  import { useDomicile, watch } from "@domicile-svelte/svelte";
  import {
    addressOf,
    Bookmarks,
    type FloatRule,
    focusNewWindows,
    parseRules,
    provideBookmarks,
    providePageBar,
    provideSearch,
    Scrolling,
  } from "@domicile-svelte/windows";
  import { innerHeight, innerWidth } from "svelte/reactivity/window";

  // Inlined, so the bundle needs no asset served beside it. Traced with
  // potrace, a layer per color, from swaylock's picture in croshome
  // (hosts/shitbox/lockscreen.jpg), so it is sharp at any size.
  import lockscreen from "./assets/lockscreen.svg?inline";
  import { lineEdit } from "./line-keys";
  import { options } from "./options";
  import { listSetting, parseScreens, roomOf, type Screen, type ScreenRule, screensOf } from "./screens";
  import { gestureRunner, type GestureLine, grabsOf, parseGestures } from "./gestures";
  import { parseSize, virtualMonitors } from "./virtual-monitors";

  const domicile = useDomicile();
  $effect(() => focusNewWindows(domicile.windows));

  // Readline's line keys in every text field the shell draws. Captured, so a
  // window's own chord, such as the browser's, never sees one it took.
  $effect(() => {
    const edit = (event: KeyboardEvent) => {
      const field = event.target;
      const isText =
        (field instanceof HTMLInputElement && /^(text|search|url|email|password)$/.test(field.type)) ||
        field instanceof HTMLTextAreaElement;
      if (!isText || event.metaKey || (event.ctrlKey && event.altKey) || event.shiftKey) {
        return;
      }
      const chord = `${event.ctrlKey ? "Ctrl+" : event.altKey ? "Alt+" : ""}${event.key}`;
      const value = field.value;
      const start = field.selectionStart ?? value.length;
      const end = field.selectionEnd ?? start;
      // A text area edits the line the caret is on.
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const lineEnd = value.indexOf("\n", end) === -1 ? value.length : value.indexOf("\n", end);
      const done = lineEdit(chord, value.slice(lineStart, lineEnd), start - lineStart, end - lineStart);
      if (done === undefined) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (done.kind === "move") {
        field.setSelectionRange(lineStart + done.to, lineStart + done.to);
      } else if (done.from !== done.to) {
        field.setRangeText("", lineStart + done.from, lineStart + done.to, "end");
        field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
      }
    };
    document.addEventListener("keydown", edit, { capture: true });
    return () => document.removeEventListener("keydown", edit, { capture: true });
  });

  const pageBar = providePageBar();
  const search = provideSearch();
  const bookmarks = provideBookmarks(new Bookmarks(domicile.files, domicile.session));
  let tabWidth = $state(options.tabWidth.default);
  let gio = $state(options.gio.default);
  let nightLightOptions = $state(readOptions(options, undefined).values.nightLight);
  let floatRules = $state<FloatRule[]>([]);
  let screenRules = $state.raw<ScreenRule[]>([]);
  let gestureLines = $state.raw<GestureLine[]>([]);
  $effect(() =>
    watchShellOptions(domicile, options, (values) => {
      search.engine = values.search;
      search.suggestions = values.suggest;
      tabWidth = values.tabWidth;
      nightLightOptions = values.nightLight;
      gio = values.gio;
      const { rules, bad } = parseRules(values.floating);
      floatRules = rules;
      for (const line of bad) {
        console.error("[windows] a floating rule that does not compile:", line);
      }
      const screenLines = parseScreens(values.screens);
      screenRules = screenLines.rules;
      for (const line of screenLines.bad) {
        console.error("[shell] a screens line that is not NAME key=value...:", line);
      }
      const gestures = parseGestures(values.gestures);
      gestureLines = gestures.bindings;
      for (const line of gestures.bad) {
        console.error("[shell] a gestures line that is not GESTURE COMMAND...:", line);
      }
    }),
  );
  let layout = $state<ReturnType<typeof Scrolling>>();

  const displays = watch(domicile.displays, "change", () => domicile.displays.list);
  const screens = $derived(
    screensOf(displays.current, screenRules, { width: innerWidth.current ?? 0, height: innerHeight.current ?? 0 }),
  );
  const main = $derived(screens.find(({ role }) => role === "main"));
  const locked = watch(domicile.session, "lockchange", () => domicile.session.locked);
  // In the order the bar shows them.
  const LEFT = ["idle", "workspaces", "keymap"];
  const RIGHT = [
    "agents",
    "capturing",
    "monitor",
    "volume",
    "drives",
    "network",
    "bluetooth",
    "night-light",
    "downloads",
    "extensions",
    "tray",
    "cast",
    "notifications",
    "clock",
  ];
  const OFF_BAR = ["workspaces", "title", "clock"];
  const barOf = (screen: Screen): ReadonlySet<string> =>
    new Set(listSetting(screen, "bar", screen.role === "main" ? [...LEFT, "title", ...RIGHT] : OFF_BAR));
  const mainBar = $derived(main === undefined ? new Set<string>() : barOf(main));
  // Where each screen's windows go, the main screen's first: it is home to the
  // windows of a screen that goes.
  const BAR_HEIGHT = 32;
  const GUTTER = 8;
  const places = $derived(
    [...screens]
      .sort((one, other) => Number(other.role === "main") - Number(one.role === "main"))
      .map(({ name, x, y, width, height }) => {
        const box = { x, y, width, height };
        return { name, box, room: roomOf(box, BAR_HEIGHT, GUTTER) };
      }),
  );
  const launch = (argv: string[]) => () => domicile.processes.launch(argv);

  const apps = installedSource(domicile);
  const homeFiles = filesSource(domicile, apps, (path) => layout?.openOwn("files", path, "Files"));

  // What applications set through the Wallpaper portal.
  const wallpaper = watch(domicile.portals, "change", () => domicile.portals.wallpaper);
  const background = picture(() => wallpaper.current?.background);
  const lockPicture = picture(() => wallpaper.current?.lockscreen);

  const web: Source = {
    search: (query) => {
      // A typed path is a file's row, not a site's.
      const address = typedPath(query) === undefined ? addressOf(query, search.engine) : undefined;
      return address === undefined
        ? []
        : [
            {
              key: "web",
              label: address.kind === "url" ? address.url : `Search the web for “${address.words}”`,
              detail: address.private === true ? "private window" : "browser",
              icon: apps.icon("web-browser"),
              run: () =>
                address.private === true
                  ? domicile.browser.openPrivate(address.url)
                  : domicile.browser.open(address.url),
            },
          ];
    },
  };

  const windowList: Source = {
    search: (query) =>
      matching(layout?.listing() ?? [], query, (window) => [window.title, window.app]).map((window) => ({
        key: `window:${window.key}`,
        label: window.title,
        detail: window.parked ? `${window.app} · parked` : window.app,
        private: window.private,
        icon: window.app === "browser" ? apps.icon("web-browser") : apps.appIcon(window.app),
        run: () => layout?.show(window.key),
      })),
  };

  const bookmarked: Source = {
    search: (query) =>
      matching(bookmarks.list, query, ({ title, url }) => [title, url]).map((bookmark) => ({
        key: `bookmark:${bookmark.url}`,
        label: bookmark.title === "" ? bookmark.url : bookmark.title,
        detail: bookmark.url,
        icon: apps.icon("web-browser"),
        run: () => domicile.browser.open(bookmark.url),
      })),
  };

  const copies: Source = {
    search: (query) =>
      matching(domicile.clipboard.entries ?? [], query, ({ preview }) => [preview]).map((entry) => ({
        key: `copy:${entry.id}`,
        label: entry.preview,
        detail: entry.current ? "on the clipboard" : "",
        icon: entry.thumbnail,
        run: () => {
          domicile.clipboard.copy(entry.id);
          layout?.refocus();
        },
      })),
  };

  let keymap = $state<ReturnType<typeof Keymap>>();
  let cast = $state<ReturnType<typeof Cast>>();
  // The TV could show a toast.
  let isCasting = $state(false);
  let downloads = $state<ReturnType<typeof Downloads>>();
  let nightLight = $state<ReturnType<typeof NightLight>>();
  let monitor = $state<ReturnType<typeof Monitor>>();
  let volume = $state<ReturnType<typeof Volume>>();
  let notifications = $state<ReturnType<typeof Notifications>>();

  // Kept while closed: the launcher still reads its sources as it goes.
  let launcher = $state.raw<{ sources: Source[]; placeholder: string }>({ sources: [], placeholder: "" });
  let isLauncherOpen = $state(false);
  const openLauncher = (sources: Source[], placeholder: string) => {
    launcher = { sources, placeholder };
    isLauncherOpen = true;
  };
  const openApps = () => {
    apps.reload().catch((error: unknown) => console.error("[launcher] apps:", error));
    openLauncher([apps, bookmarked, homeFiles, web], "Run an app, or open a file or an address");
  };
  const closeLauncher = () => {
    if (isLauncherOpen) {
      isLauncherOpen = false;
      layout?.refocus();
    }
  };

  const logged = <T extends {}>(what: string, asked: Promise<Result<T, SystemError>>) => {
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

  // Each chord, what it does in words and what it runs. The explorer
  // (Meta+Shift+space) lists them by group.
  const keys: Binding[] = [
    { chord: "Meta+Return", group: "Apps", label: "Terminal", run: launch(["kitty"]) },
    { chord: "Meta+b", group: "Apps", label: "New browser window", run: () => domicile.browser.open("about:blank") },
    { chord: "Meta+e", group: "Apps", label: "Files", run: () => layout?.openOwn("files", "", "Files") },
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
      run: openApps,
    },
    {
      chord: "Meta+Tab",
      group: "Windows",
      label: "Find a window",
      run: () => {
        // Window rows take their app's icon from the entries.
        apps.reload().catch((error: unknown) => console.error("[launcher] apps:", error));
        openLauncher([windowList], "Windows");
      },
    },
    { chord: "Meta+v", group: "Apps", label: "Clipboard history", run: () => openLauncher([copies], "History") },
    { chord: "Meta+q", group: "Windows", label: "Close the window", run: () => layout?.close() },
    { chord: "Meta+p", group: "Windows", label: "Park the window", run: () => layout?.park() },
    { chord: "Meta+r", group: "Windows", label: "Cycle the column's width", run: () => layout?.cycleWidth() },
    { chord: "Meta+f", group: "Windows", label: "Maximize", run: () => layout?.maximize() },
    { chord: "Meta+Shift+F", group: "Windows", label: "Fullscreen", run: () => layout?.toggleFullscreen() },
    { chord: "Meta+Shift+Tab", group: "Windows", label: "Float or tile", run: () => layout?.toggleFloating() },
    { chord: "Meta+c", group: "Windows", label: "Center the column", run: () => layout?.center() },
    {
      chord: "Meta+comma",
      group: "Windows",
      label: "Take the next window into the column",
      run: () => layout?.consume(),
    },
    {
      chord: "Meta+period",
      group: "Windows",
      label: "Put the window in a column of its own",
      run: () => layout?.expel(),
    },
    {
      chord: "Meta+bracketleft",
      group: "Windows",
      label: "Into or out of the column on the left",
      run: () => layout?.consumeOrExpel("left"),
    },
    {
      chord: "Meta+bracketright",
      group: "Windows",
      label: "Into or out of the column on the right",
      run: () => layout?.consumeOrExpel("right"),
    },
    { chord: "Meta+t", group: "Stacks", label: "New browser tab in the stack", run: () => layout?.newTab() },
    // The column keys above with Shift, for stacks.
    {
      chord: "Meta+Shift+comma",
      group: "Stacks",
      label: "Take the next window into the stack",
      run: () => layout?.pullIntoStack(),
    },
    {
      chord: "Meta+Shift+period",
      group: "Stacks",
      label: "Put the tab in a cell of its own",
      run: () => layout?.unstack(),
    },
    {
      chord: "Meta+Shift+bracketleft",
      group: "Stacks",
      label: "Into or out of the stack on the left",
      run: () => layout?.stackOrUnstack("left"),
    },
    {
      chord: "Meta+Shift+bracketright",
      group: "Stacks",
      label: "Into or out of the stack on the right",
      run: () => layout?.stackOrUnstack("right"),
    },
    ...(
      [
        ["h", "Left", "previous"],
        ["l", "Right", "next"],
      ] as const
    ).flatMap(([letter, arrow, side]): Binding[] => [
      {
        chord: `Meta+Alt+${letter}`,
        group: "Stacks",
        label: `Focus the ${side} tab`,
        run: () => layout?.focusTab(side),
      },
      {
        chord: `Meta+Alt+${arrow}`,
        group: "Stacks",
        label: `Focus the ${side} tab`,
        run: () => layout?.focusTab(side),
      },
      {
        chord: `Meta+Alt+Shift+${letter.toUpperCase()}`,
        group: "Stacks",
        label: `Move the tab to the ${side} place`,
        run: () => layout?.moveTab(side),
      },
    ]),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((number): Binding => ({
      chord: `Meta+Alt+${number}`,
      group: "Stacks",
      label: number === 9 ? "Focus the last tab" : `Focus tab ${number}`,
      run: () => layout?.focusNthTab(number === 9 ? Infinity : number),
    })),
    // The layout keys as croshome's niri config binds them.
    ...(
      [
        ["h", "Left", "left"],
        ["j", "Down", "down"],
        ["k", "Up", "up"],
        ["l", "Right", "right"],
      ] as const
    ).flatMap(([letter, arrow, way]): Binding[] => [
      { chord: `Meta+${letter}`, group: "Focus", label: `Focus ${way}`, run: () => layout?.move(way) },
      { chord: `Meta+${arrow}`, group: "Focus", label: `Focus ${way}`, run: () => layout?.move(way) },
    ]),
    { chord: "Meta+Home", group: "Focus", label: "Focus the first column", run: () => layout?.moveToEdge("first") },
    { chord: "Meta+End", group: "Focus", label: "Focus the last column", run: () => layout?.moveToEdge("last") },
    { chord: "Meta+o", group: "Focus", label: "Overview", run: () => layout?.toggleOverview() },
    { chord: "Meta+Ctrl+h", group: "Move", label: "Move the column left", run: () => layout?.moveColumn("left") },
    { chord: "Meta+Ctrl+l", group: "Move", label: "Move the column right", run: () => layout?.moveColumn("right") },
    {
      chord: "Meta+Ctrl+j",
      group: "Move",
      label: "Move the window down, or to the workspace below",
      run: () => layout?.moveWindowOrToWorkspace("down"),
    },
    {
      chord: "Meta+Ctrl+k",
      group: "Move",
      label: "Move the window up, or to the workspace above",
      run: () => layout?.moveWindowOrToWorkspace("up"),
    },
    { chord: "Meta+Ctrl+Left", group: "Move", label: "Move the column left", run: () => layout?.moveColumn("left") },
    { chord: "Meta+Ctrl+Right", group: "Move", label: "Move the column right", run: () => layout?.moveColumn("right") },
    { chord: "Meta+Ctrl+Down", group: "Move", label: "Move the window down", run: () => layout?.moveWindow("down") },
    { chord: "Meta+Ctrl+Up", group: "Move", label: "Move the window up", run: () => layout?.moveWindow("up") },
    { chord: "Meta+Ctrl+Home", group: "Move", label: "Move the column first", run: () => layout?.moveColumn("first") },
    { chord: "Meta+Ctrl+End", group: "Move", label: "Move the column last", run: () => layout?.moveColumn("last") },
    { chord: "Meta+Shift+H", group: "Move", label: "Move the column left", run: () => layout?.moveColumn("left") },
    { chord: "Meta+Shift+L", group: "Move", label: "Move the column right", run: () => layout?.moveColumn("right") },
    { chord: "Meta+Shift+J", group: "Move", label: "Move the window down", run: () => layout?.moveWindow("down") },
    { chord: "Meta+Shift+K", group: "Move", label: "Move the window up", run: () => layout?.moveWindow("up") },
    {
      chord: "Meta+Ctrl+Shift+H",
      group: "Move",
      label: "Move the column to the screen on the left",
      run: () => layout?.moveToScreen("left"),
    },
    {
      chord: "Meta+Ctrl+Shift+L",
      group: "Move",
      label: "Move the column to the screen on the right",
      run: () => layout?.moveToScreen("right"),
    },
    { chord: "Meta+u", group: "Workspaces", label: "Workspace below", run: () => layout?.focusWorkspace("down") },
    { chord: "Meta+i", group: "Workspaces", label: "Workspace above", run: () => layout?.focusWorkspace("up") },
    {
      chord: "Meta+Shift+U",
      group: "Workspaces",
      label: "Move the column to the workspace below",
      run: () => layout?.moveToWorkspace("down"),
    },
    {
      chord: "Meta+Shift+I",
      group: "Workspaces",
      label: "Move the column to the workspace above, or a new first one",
      run: () => layout?.moveToWorkspace("up"),
    },
    {
      chord: "Alt+Tab",
      group: "Workspaces",
      label: "The workspace before",
      run: () => layout?.focusWorkspace("previous"),
    },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((number): Binding[] => [
      {
        chord: `Meta+${number}`,
        group: "Workspaces",
        label: `Workspace ${number}`,
        run: () => layout?.focusWorkspace(number),
      },
      {
        chord: `Meta+Ctrl+${number}`,
        group: "Workspaces",
        label: `Move the window to workspace ${number}`,
        run: () => layout?.moveToWorkspace(number),
      },
    ]),
    { chord: "Meta+space", group: "Desktop", label: "Next keyboard layout", run: () => keymap?.next() },
    { chord: "Meta+Shift+space", group: "Desktop", label: "These keybindings", run: () => toggleExplorer() },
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
    { chord: "XF86AudioRaiseVolume", group: "Media", label: "Volume up", run: () => volume?.up() },
    { chord: "XF86AudioLowerVolume", group: "Media", label: "Volume down", run: () => volume?.down() },
    { chord: "XF86AudioMute", group: "Media", label: "Mute the output", run: () => volume?.mute() },
    { chord: "XF86AudioMicMute", group: "Media", label: "Mute the microphone", run: () => volume?.micMute() },
    // croshome installs `domicile-quit`: SIGTERM to the launcher.
    { chord: "Meta+Shift+E", group: "Desktop", label: "Quit the desktop", run: launch(["domicile-quit"]) },
  ];
  const bindings: Readonly<Record<string, () => void>> = Object.fromEntries(keys.map(({ chord, run }) => [chord, run]));

  // The keybinding explorer. While it is open, a grabbed chord is shown in it
  // rather than run, except its own, which closes it.
  let explorer = $state<ReturnType<typeof Explorer>>();
  let isExplorerOpen = $state(false);
  const toggleExplorer = () => {
    isExplorerOpen = !isExplorerOpen;
    if (!isExplorerOpen) {
      layout?.refocus();
    }
  };
  const closeExplorer = () => {
    if (isExplorerOpen) {
      isExplorerOpen = false;
      layout?.refocus();
    }
  };
  const pressed = (chord: string) => {
    if (isExplorerOpen && chord !== "Meta+Shift+space") {
      explorer?.heard(chord);
    } else {
      bindings[chord]?.();
    }
  };

  $effect(() => {
    for (const chord of Object.keys(bindings)) {
      // A chord the keyboard cannot type throws; the others still bind.
      try {
        domicile.keyboard.grab(chord);
      } catch (error) {
        console.error("[shell] grabbing", chord, error);
      }
    }
    const unlisten = domicile.keyboard.on("shortcut", ({ chord }) => pressed(chord));
    return () => {
      unlisten();
      for (const chord of Object.keys(bindings)) {
        domicile.keyboard.ungrab(chord);
      }
    };
  });

  // The `gestures` option: each runs its shell command, as `send-shell` would.
  $effect(() => {
    const grabbed = grabsOf(gestureLines).filter((gesture) => {
      try {
        domicile.gestures.grab(gesture);
        return true;
      } catch (error) {
        console.error("[shell] grabbing", gesture, error);
        return false;
      }
    });
    const unlisten = domicile.gestures.on(
      "gesture",
      gestureRunner(gestureLines, (words) => {
        runWords(words, undefined)
          .then((result) =>
            result.match({
              Ok: () => undefined,
              Err: (why) => console.error("[shell] gesture", words.join(" "), why),
            }),
          )
          .catch((error: unknown) => console.error("[shell] gesture", words.join(" "), error));
      }),
    );
    return () => {
      unlisten();
      for (const gesture of grabbed) {
        domicile.gestures.ungrab(gesture);
      }
    };
  });

  // How long tiles take to ease into a new box; `settle-ms` slows it down to
  // watch it.
  let settle = $state(220);
  // `let-go-ms`, as `settle-ms`.
  let letGoAfter = $state(5 * 60_000);

  // `domicile send-shell <command>...`: the layout actions by name, as niri
  // msg has them, for scripts and for testing without the keyboard.
  type Command = {
    usage: string;
    description: string;
    run: (args: readonly string[]) => Result<CommandRan, string> | Promise<Result<CommandRan, string>>;
    /**
     * What it does when agent seat `agent` sends it, on the agent's own desk.
     * A command without one acts on the user's desk, so an agent's is refused.
     */
    forAgent?: (args: readonly string[], agent: string) => Result<CommandRan, string>;
  };
  const ran = (action: () => void): Result<CommandRan, string> => {
    action();
    return Ok("ran");
  };
  const workspace = (word: string | undefined): number | "up" | "down" | undefined =>
    word === "up" || word === "down" ? word : Number(word) >= 1 ? Number(word) : undefined;
  const virtual = virtualMonitors(domicile.displays);
  const screenWord = (word: string | undefined) =>
    word === undefined
      ? undefined
      : word === "left" || word === "right" || screens.some(({ name }) => name === word)
        ? word
        : undefined;
  const commands: Record<string, Command> = {
    "focus-screen": {
      usage: "focus-screen left|right|<name>",
      description: "Give the keyboard to another screen, to the window it shows that had it last.",
      run: ([word]) => {
        const target = screenWord(word);
        return target === undefined
          ? Err(`focus-screen takes left, right or one of: ${screens.map(({ name }) => name).join(", ")}`)
          : ran(() => layout?.focusScreen(target));
      },
    },
    "move-to-screen": {
      usage: "move-to-screen left|right|<name>",
      description: "Move the active column to the workspace another screen shows.",
      run: ([word]) => {
        const target = screenWord(word);
        return target === undefined
          ? Err(`move-to-screen takes left, right or one of: ${screens.map(({ name }) => name).join(", ")}`)
          : ran(() => layout?.moveToScreen(target));
      },
    },
    "virtual-monitor": {
      usage: "virtual-monitor add [<width>x<height>]|remove",
      description: "Add a monitor with no connector, 1920x1080 unless given, or remove the newest added.",
      run: async ([verb, size, ...rest]) => {
        if (verb === "remove" && size === undefined) {
          return virtual.remove().map((output) => ({ output: `removed ${output}` }));
        }
        const wanted = parseSize(size);
        if (verb !== "add" || wanted === undefined || rest.length > 0) {
          return Err("virtual-monitor takes add [<width>x<height>] or remove");
        }
        const added = await virtual.add(wanted);
        return added.match({
          Ok: (output): Result<CommandRan, string> => Ok({ output: `added ${output}` }),
          Err: (error) => Err(`could not add a virtual monitor: ${error.message}`),
        });
      },
    },
    workspace: {
      usage: "workspace <number>|up|down|previous",
      description: "Show a workspace. From an agent: open its windows there.",
      run: ([word]) => {
        const target = word === "previous" ? word : workspace(word);
        return target === undefined
          ? Err("workspace takes a number, up, down or previous")
          : ran(() => layout?.focusWorkspace(target));
      },
      forAgent: ([word], agent) => {
        const target = Number(word);
        return Number.isInteger(target) && target >= 1
          ? ran(() => layout?.chooseAgentWorkspace(agent, target))
          : Err("an agent's workspace takes a number");
      },
    },
    "move-to-workspace": {
      usage: "move-to-workspace <number>|up|down",
      description: "Move the active column to a workspace. Up from the first makes a new first one.",
      run: ([word]) => {
        const target = workspace(word);
        return target === undefined
          ? Err("move-to-workspace takes a number, up or down")
          : ran(() => layout?.moveToWorkspace(target));
      },
    },
    focus: {
      usage: "focus left|right|up|down",
      description: "Focus the neighbor of the active window.",
      run: ([direction]) =>
        direction === "left" || direction === "right" || direction === "up" || direction === "down"
          ? ran(() => layout?.move(direction))
          : Err("focus takes left, right, up or down"),
    },
    floating: {
      usage: "floating",
      description: "Float the active window over the strip, or tile it again.",
      run: () => ran(() => layout?.toggleFloating()),
    },
    maximize: {
      usage: "maximize",
      description: "Maximize the active column, or give it back its width.",
      run: () => ran(() => layout?.maximize()),
    },
    fullscreen: {
      usage: "fullscreen",
      description: "Fill the screen with the active window, or put it back.",
      run: () => ran(() => layout?.toggleFullscreen()),
    },
    "cycle-width": {
      usage: "cycle-width",
      description: "Step the active column through the preset widths.",
      run: () => ran(() => layout?.cycleWidth()),
    },
    center: {
      usage: "center",
      description: "Scroll the active column to the middle of the view.",
      run: () => ran(() => layout?.center()),
    },
    consume: {
      usage: "consume",
      description: "Take the next column's top window into the active column.",
      run: () => ran(() => layout?.consume()),
    },
    expel: {
      usage: "expel",
      description: "Move the active window to a column of its own.",
      run: () => ran(() => layout?.expel()),
    },
    "consume-or-expel": {
      usage: "consume-or-expel left|right",
      description: "niri's consume-or-expel-window-left and -right.",
      run: ([side]) =>
        side === "left" || side === "right"
          ? ran(() => layout?.consumeOrExpel(side))
          : Err("consume-or-expel takes left or right"),
    },
    "stack-or-unstack": {
      usage: "stack-or-unstack left|right",
      description: "Join the stack beside the active window, or leave its own for a column on that side.",
      run: ([side]) =>
        side === "left" || side === "right"
          ? ran(() => layout?.stackOrUnstack(side))
          : Err("stack-or-unstack takes left or right"),
    },
    "pull-into-stack": {
      usage: "pull-into-stack",
      description: "Take the next column's top window into the active window's stack.",
      run: () => ran(() => layout?.pullIntoStack()),
    },
    unstack: {
      usage: "unstack",
      description: "Move the active tab to a cell of its own under its stack.",
      run: () => ran(() => layout?.unstack()),
    },
    tab: {
      usage: "tab previous|next|<number>",
      description: "Focus a tab of the active window's stack.",
      run: ([which]) =>
        which === "previous" || which === "next"
          ? ran(() => layout?.focusTab(which))
          : Number(which) >= 1
            ? ran(() => layout?.focusNthTab(Number(which)))
            : Err("tab takes previous, next or a number"),
    },
    "new-tab": {
      usage: "new-tab",
      description: "Open a blank browser page as a tab of the active window's stack.",
      run: () => ran(() => layout?.newTab()),
    },
    files: {
      usage: "files [folder]",
      description: "Open a file browser, in the home or in a folder (~ for the home).",
      run: ([folder]) => ran(() => layout?.openOwn("files", folder ?? "", "Files")),
    },
    "move-tab": {
      usage: "move-tab previous|next",
      description: "Move the active tab one place in its stack.",
      run: ([side]) =>
        side === "previous" || side === "next"
          ? ran(() => layout?.moveTab(side))
          : Err("move-tab takes previous or next"),
    },
    overview: {
      usage: "overview [open|close]",
      description: "Open the overview of every window, or close it on the active one.",
      run: ([how]) =>
        how === undefined
          ? ran(() => layout?.toggleOverview())
          : how === "open" || how === "close"
            ? ran(() => layout?.setOverview(how === "open"))
            : Err("overview takes open, close or nothing"),
    },
    launcher: {
      usage: "launcher",
      description: "Open the launcher of apps, files and addresses, or close it.",
      run: () => ran(() => (isLauncherOpen ? closeLauncher() : openApps())),
    },
    park: {
      usage: "park",
      description: "Take the active window off the strip.",
      run: () => ran(() => layout?.park()),
    },
    close: {
      usage: "close",
      description: "Ask the active window to close.",
      run: () => ran(() => layout?.close()),
    },
    unload: {
      usage: "unload",
      description: "Park the active page, and free its memory until it is shown.",
      run: () => ran(() => layout?.unload()),
    },
    notifications: {
      usage: "notifications",
      description: "Open the notification history, or close it.",
      run: () => ran(() => notifications?.toggle()),
    },
    cast: {
      usage: "cast",
      description: "Open the panel that casts to TVs, or close it.",
      run: () => ran(() => cast?.toggle()),
    },
    downloads: {
      usage: "downloads",
      description: "Open the list of downloads, or close it.",
      run: () => ran(() => downloads?.toggle()),
    },
    "night-light": {
      usage: "night-light",
      description: "Turn the night light on or off.",
      run: () => ran(() => nightLight?.toggle()),
    },
    monitor: {
      usage: "monitor",
      description: "Open the system monitor, or close it.",
      run: () => ran(() => monitor?.toggle()),
    },
    "let-go-ms": {
      usage: "let-go-ms <ms>",
      description: "Set how long a page is out of view before it may be unloaded.",
      run: ([ms]) => {
        const value = Number(ms);
        return Number.isFinite(value) && value >= 0
          ? ran(() => (letGoAfter = value))
          : Err("let-go-ms takes a number of milliseconds");
      },
    },
    "settle-ms": {
      usage: "settle-ms <ms>",
      description: "Set how long tiles take to ease into a new box.",
      run: ([ms]) => {
        const value = Number(ms);
        return Number.isFinite(value) && value >= 0
          ? ran(() => (settle = value))
          : Err("settle-ms takes a number of milliseconds");
      },
    },
  };

  // An agent's command reaches this page once a command is marked `agent`,
  // whatever its words: only `forAgent` may run it, never the user's `run`.
  const runCommand = ({ words, agent }: ShellCommand) => runWords(words, agent);
  const runWords = async (
    [name, ...args]: readonly string[],
    agent: string | undefined,
  ): Promise<Result<CommandRan, string>> => {
    const command = name === undefined ? undefined : commands[name];
    if (command === undefined) {
      return Err(`unknown command: ${name ?? ""}`);
    }
    if (agent === undefined) {
      return command.run(args);
    }
    return command.forAgent === undefined
      ? Err(`${name} acts on the user's desk, so an agent can't run it`)
      : command.forAgent(args, agent);
  };

  $effect(() => {
    let stop = () => {};
    const hear = async (items: ReadableStream<ShellCommand>) => {
      const reader = items.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          return;
        }
        runCommand(value)
          .then((result) => domicile.shell.answer(value.sent, result))
          .then((answered) =>
            answered.match({ Ok: () => undefined, Err: (error) => console.error("[shell] answer", error) }),
          )
          .catch((error: unknown) => console.error("[shell] answer", error));
      }
    };
    const help = Object.values(commands).map(({ usage, description, forAgent }) => ({
      usage,
      description,
      ...(forAgent === undefined ? {} : { agent: true }),
    }));
    domicile.shell
      .commands(help, [])
      .then((listening) =>
        listening.match({
          Ok: ({ items, stop: end }) => {
            stop = end;
            hear(items).catch((error: unknown) => console.error("[shell] commands", error));
          },
          Err: (error) => console.error("[shell] commands", error),
        }),
      )
      .catch((error: unknown) => console.error("[shell] commands", error));
    return () => stop();
  });
</script>

<!-- An item of an off monitor's bar, without the main bar's handles. -->
{#snippet offItem(name: string, screen: string)}
  {#if name === "idle"}<Idle onclicked={() => layout?.refocus()} />
  {:else if name === "workspaces"}<Workspaces
      workspaces={layout?.listWorkspaces(screen) ?? []}
      onpick={(number) => layout?.focusWorkspace(number, screen)}
    />
  {:else if name === "keymap"}<Keymap onclicked={() => layout?.refocus()} />
  {:else if name === "title"}<WindowTitle />
  {:else if name === "agents"}<Agents onclose={() => layout?.refocus()} />
  {:else if name === "capturing"}<Capturing />
  {:else if name === "monitor"}<Monitor onclose={() => layout?.refocus()} />
  {:else if name === "volume"}<Volume onclose={() => layout?.refocus()} />
  {:else if name === "drives"}<Drives onclose={() => layout?.refocus()} />
  {:else if name === "network"}<Network onclose={() => layout?.refocus()} />
  {:else if name === "bluetooth"}<Bluetooth onclose={() => layout?.refocus()} />
  {:else if name === "night-light"}<NightLight options={nightLightOptions} onclicked={() => layout?.refocus()} />
  {:else if name === "downloads"}<Downloads onclose={() => layout?.refocus()} />
  {:else if name === "extensions"}<Extensions onclose={() => layout?.refocus()} />
  {:else if name === "tray"}<Tray icon={apps.icon} onclose={() => layout?.refocus()} />
  {:else if name === "cast"}<Cast onclose={() => layout?.refocus()} />
  {:else if name === "notifications"}<Notifications
      quiet
      onclose={() => layout?.refocus()}
      onshow={(id) => void layout?.show(`browser:${id}`)}
    />
  {:else if name === "clock"}<Clock />
  {/if}
{/snippet}

<!-- The page spans every monitor: under all, each one's wallpaper; then the
     main screen, which draws every screen's windows; then each off screen's
     bar, over the windows. Each screen is a size container, so what is fixed
     in it, and its cqw and cqh, are its own. -->
<div class="desk">
  {#each screens as screen (screen.name)}
    <div
      class="wallpaper"
      style:left="{screen.x}px"
      style:top="{screen.y}px"
      style:width="{screen.width}px"
      style:height="{screen.height}px"
      style:background-image={background.url === undefined ? undefined : `url("${background.url}")`}
    ></div>
  {/each}
  <!-- Not inside the main screen's own element: a new main screen moves it,
       and the windows keep their workspaces. -->
  {#if main !== undefined}
    <!-- Not hidden under the lock screen, only covered: a hidden <app> reports no
         area, the compositor hides its window, and the keyboard handed back on
         unlock reaches a window not yet shown again. -->
    <div
      class="main"
      data-screen={main.name}
      style:left="{main.x}px"
      style:top="{main.y}px"
      style:width="{main.width}px"
      style:height="{main.height}px"
    >
      <!-- Every item stays mounted, shown or not: keys and commands act
           through them, such as the volume keys. -->
      <Bar>
        {#snippet left()}
          <span class="slot" class:gone={!mainBar.has("idle")}><Idle onclicked={() => layout?.refocus()} /></span>
          <span class="slot" class:gone={!mainBar.has("workspaces")}>
            <Workspaces
              workspaces={layout?.listWorkspaces(main.name) ?? []}
              onpick={(number) => layout?.focusWorkspace(number, main.name)}
            />
          </span>
          <span class="slot" class:gone={!mainBar.has("keymap")}>
            <Keymap bind:this={keymap} onclicked={() => layout?.refocus()} />
          </span>
        {/snippet}
        {#snippet center()}
          {#if pageBar.controls !== undefined}{@render pageBar.controls()}{:else if mainBar.has("title")}<WindowTitle
            />{/if}
        {/snippet}
        {#snippet right()}
          <span class="slot" class:gone={!mainBar.has("agents")}><Agents onclose={() => layout?.refocus()} /></span>
          <span class="slot" class:gone={!mainBar.has("capturing")}><Capturing /></span>
          <span class="slot" class:gone={!mainBar.has("monitor")}>
            <Monitor bind:this={monitor} onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("volume")}>
            <Volume bind:this={volume} onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("drives")}><Drives onclose={() => layout?.refocus()} /></span>
          <span class="slot" class:gone={!mainBar.has("network")}><Network onclose={() => layout?.refocus()} /></span>
          <span class="slot" class:gone={!mainBar.has("bluetooth")}>
            <Bluetooth onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("night-light")}>
            <NightLight bind:this={nightLight} options={nightLightOptions} onclicked={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("downloads")}>
            <Downloads bind:this={downloads} onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("extensions")}>
            <Extensions onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("tray")}>
            <Tray icon={apps.icon} onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("cast")}>
            <Cast bind:this={cast} oncasting={(casting) => (isCasting = casting)} onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("notifications")}>
            <Notifications
              bind:this={notifications}
              quiet={isCasting}
              onclose={() => layout?.refocus()}
              onshow={(id) => void layout?.show(`browser:${id}`)}
            />
          </span>
          <span class="slot" class:gone={!mainBar.has("clock")}><Clock /></span>
        {/snippet}
      </Bar>
      <!-- From the page's corner: every screen's windows are drawn here. -->
      <div class="windows" style:left="{-main.x}px" style:top="{-main.y}px">
        <Scrolling
          bind:this={layout}
          screens={places}
          {settle}
          {letGoAfter}
          {tabWidth}
          {floatRules}
          iconOf={(app) =>
            app === "browser"
              ? apps.icon("web-browser")
              : app === "files"
                ? apps.icon("system-file-manager")
                : apps.appIcon(app)}
        >
          {#snippet drawOwn(window, hooks)}
            {#if window.kind === "files"}
              <Files start={window.start} {gio} {...hooks} />
            {/if}
          {/snippet}
        </Scrolling>
      </div>
      <PictureInPicture onclose={() => layout?.refocus()} />
      <CaptivePortal onclose={() => layout?.refocus()} />

      {#if isLauncherOpen}
        <!-- Opened again, it starts from an empty query. -->
        {#key launcher}
          <Launcher sources={launcher.sources} placeholder={launcher.placeholder} onclose={closeLauncher} />
        {/key}
      {/if}
      {#if isExplorerOpen}
        <Explorer bind:this={explorer} bindings={keys} onclose={closeExplorer} />
      {/if}
      <Portals onclose={() => layout?.refocus()} icon={apps.appIcon} chords={Object.keys(bindings)} />
      <Lock background={lockPicture.url ?? lockscreen} onunlock={() => layout?.refocus()} />
    </div>
  {/if}
  {#each screens.filter(({ role }) => role === "off") as screen (screen.name)}
    {@const items = barOf(screen)}
    <div
      class="screen"
      data-screen={screen.name}
      style:left="{screen.x}px"
      style:top="{screen.y}px"
      style:width="{screen.width}px"
      style:height="{screen.height}px"
    >
      <!-- A fullscreen window there covers it. -->
      {#if layout?.coveredScreen() !== screen.name}
        <Bar>
          {#snippet left()}
            {#each LEFT.filter((name) => items.has(name)) as name (name)}{@render offItem(name, screen.name)}{/each}
          {/snippet}
          {#snippet center()}
            {#if items.has("title")}{@render offItem("title", screen.name)}{/if}
          {/snippet}
          {#snippet right()}
            {#each RIGHT.filter((name) => items.has(name)) as name (name)}{@render offItem(name, screen.name)}{/each}
          {/snippet}
        </Bar>
      {/if}
      {#if locked.current !== false}
        <div class="blank"></div>
      {/if}
    </div>
  {/each}
</div>

<style>
  :global(:root) {
    scrollbar-color: #45475a transparent;
  }

  /* Not inherited, unlike the color. */
  :global(*) {
    scrollbar-width: thin;
  }

  .desk {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    /* A double click on an <app> selects the next <webview>, and paints it blue. */
    user-select: none;
  }

  .wallpaper,
  .screen,
  .main,
  .windows {
    position: absolute;
  }

  .wallpaper {
    background: #1e1e2e center / cover no-repeat;
  }

  .screen,
  .main {
    display: flex;
    flex-direction: column;
    padding: 0 8px;
    box-sizing: border-box;
    container-type: size;
  }

  /* Over the main screen's windows, which reach every screen: only what it
     draws takes the pointer. */
  .screen,
  .windows {
    pointer-events: none;
  }

  .screen > :global(*) {
    pointer-events: auto;
  }

  .windows {
    width: 100vw;
    height: 100vh;
  }

  .slot {
    display: contents;
  }

  /* Its toasts and panels too. */
  .gone {
    display: none;
  }

  /* Opaque, as the lock screen on the main monitor. */
  .blank {
    position: absolute;
    inset: 0;
    z-index: 1000;
    background: #11111b;
  }
</style>
