<script lang="ts">
  import { readOptions, watchShellOptions } from "@domicile-desktop/sdk/options";
  import type { ShellCommand } from "@domicile-desktop/sdk/shell-command";
  import { Bar } from "@domicile-svelte/bar";
  import Cast from "@domicile-svelte/bar-cast";
  import Clock from "@domicile-svelte/bar-clock";
  import Downloads from "@domicile-svelte/bar-downloads";
  import Extensions from "@domicile-svelte/bar-extensions";
  import Idle from "@domicile-svelte/bar-idle";
  import Keymap from "@domicile-svelte/bar-keymap";
  import FieldKeymap from "@domicile-svelte/bar-keymap/field";
  import Monitor from "@domicile-svelte/bar-monitor";
  import NightLight from "@domicile-svelte/bar-night-light";
  import Notifications from "@domicile-svelte/bar-notifications";
  import Settings from "@domicile-svelte/bar-settings";
  import Tray from "@domicile-svelte/bar-tray";
  import Volume from "@domicile-svelte/bar-volume";
  import Battery from "@domicile-svelte/bar-battery";
  import LockBattery from "@domicile-svelte/bar-battery/lock";
  import Bluetooth from "@domicile-svelte/bar-bluetooth";
  import Chase from "@domicile-svelte/chase";
  import Network from "@domicile-svelte/bar-network";
  import CaptivePortal from "@domicile-svelte/bar-network/captive-portal";
  import Drives from "@domicile-svelte/bar-drives";
  import Media from "@domicile-svelte/bar-media";
  import WindowTitle from "@domicile-svelte/bar-window-title";
  import Workspaces from "@domicile-svelte/bar-workspaces";
  import { Files } from "@domicile-svelte/files";
  import { Patchbay } from "@domicile-svelte/patchbay";
  import { Explorer, resolve, type Table } from "@domicile-svelte/keybinds";
  import { filesSource, installedSource, Launcher, matching, type Source, typedPath } from "@domicile-svelte/launcher";
  import { Lock } from "@domicile-svelte/lock";
  import PictureInPicture from "@domicile-svelte/pip";
  import { Agents, Capturing, picture, Portals } from "@domicile-svelte/portals";
  import { useDomicile, watch } from "@domicile-svelte/svelte";
  import { DeskTheme, paint, propertiesOf, schemeNamed } from "@domicile-svelte/theme";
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
    stateWriter,
  } from "@domicile-svelte/windows";
  import { untrack } from "svelte";
  import { innerHeight, innerWidth } from "svelte/reactivity/window";

  // Inlined, so the bundle needs no asset served beside it. Traced with
  // potrace, a layer per color, from swaylock's picture in croshome
  // (hosts/shitbox/lockscreen.jpg), so it is sharp at any size.
  import lockscreen from "./assets/lockscreen.svg?inline";
  import { commandsOf, followWords, runWords as runCommandWords } from "./commands";
  import { keysOf } from "./keys";
  import { lineEdit } from "./line-keys";
  import { options } from "./options";
  import { listSetting, parseScreens, roomOf, type Screen, type ScreenRule, screensOf } from "./screens";
  import { gestureRunner, type GestureLine, grabsOf, parseGestures } from "./gestures";
  import Navigate, { type Step } from "./Navigate.svelte";
  import { themeSource } from "./theme-picker";

  const domicile = useDomicile();
  $effect(() => focusNewWindows(domicile.windows));

  // The scheme paints the shell, and its light or dark turns the desk, which
  // tells pages (prefers-color-scheme) and apps (the settings portal).
  const deskTheme = new DeskTheme();
  $effect(() => paint(document.documentElement, deskTheme.theme));
  // ~/.local/state/domicile-svelte/theme.json, for programs that paint in the
  // desk's colours, such as a browser extension's native messaging host.
  const saveTheme = stateWriter(domicile.files, domicile.session, "theme.json", (error) =>
    console.error("[theme]", error),
  );
  $effect(() => {
    const { slug, variant } = deskTheme.theme;
    saveTheme(JSON.stringify({ slug, variant, properties: propertiesOf(deskTheme.theme) }));
  });
  $effect(() => {
    const { variant } = deskTheme.theme;
    untrack(() => {
      if (domicile.theme.current !== variant) domicile.theme.set(variant);
    });
  });
  // Windows turn once the shell has captured its old frame, for a wipe. This
  // shell draws none, so it lets them turn at once rather than after domicile's
  // one-second wait.
  $effect(() =>
    domicile.theme.on("change", () => {
      const turned = domicile.theme.current;
      if (turned !== undefined) domicile.theme.captured(turned);
    }),
  );
  const accent = watch(domicile.appearance, "change", () => {
    try {
      return domicile.appearance.accentColor;
    } catch (error) {
      console.error("[theme] the config's accent_color:", error);
      return undefined;
    }
  });
  $effect(() => {
    deskTheme.accent = accent.current;
  });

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
  let chase = $state(options.chase.default);
  let lockChase = $state<ReturnType<typeof Chase>>();
  let nightLightOptions = $state(readOptions(options, undefined).values.nightLight);
  let floatRules = $state<FloatRule[]>([]);
  let screenRules = $state.raw<ScreenRule[]>([]);
  let gestureLines = $state.raw<GestureLine[]>([]);
  $effect(() =>
    watchShellOptions(domicile, options, (values) => {
      deskTheme.configured = values.theme;
      if (schemeNamed(values.theme) === undefined) {
        console.error("[theme] no scheme named", values.theme, "in tinted-theming's; wearing", deskTheme.worn);
      }
      search.engine = values.search;
      search.suggestions = values.suggest;
      tabWidth = values.tabWidth;
      nightLightOptions = values.nightLight;
      gio = values.gio;
      chase = values.chase;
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
  const LEFT = ["settings", "idle", "workspaces", "keymap", "navigate"];
  const RIGHT = [
    "agents",
    "capturing",
    "monitor",
    "media",
    "volume",
    "drives",
    "network",
    "bluetooth",
    "battery",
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
  let media = $state<ReturnType<typeof Media>>();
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

  const keys = keysOf({
    domicile,
    layout: () => layout,
    openApps,
    findWindow: () => {
      // Window rows take their app's icon from the entries.
      apps.reload().catch((error: unknown) => console.error("[launcher] apps:", error));
      openLauncher([windowList], "Windows");
    },
    clipboard: () => openLauncher([copies], "History"),
    toggleExplorer: () => toggleExplorer(),
    keymap: () => keymap,
    volume: () => volume,
    media: () => media,
  });
  // Every chord any table binds, grabbed once: a table changes what a chord
  // runs, not whether the shell hears it.
  const chords: readonly string[] = [...new Set(keys.map(({ chord }) => chord))];
  // A chord fires under a window's shortcuts inhibitor if any table binds it so.
  const inhibited = new Set(keys.filter(({ whileInhibited }) => whileInhibited === true).map(({ chord }) => chord));
  // The key tables open now, the last opened last. See resolve in
  // @domicile-svelte/keybinds.
  const openTables = (): Table[] => (layout?.isOverview() === true ? [{ name: "overview" }] : []);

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
      resolve(keys, chord, openTables())?.run();
    }
  };

  $effect(() => {
    for (const chord of chords) {
      // A chord the keyboard cannot type throws; the others still bind.
      try {
        domicile.keyboard.grab(chord, { whileInhibited: inhibited.has(chord) });
      } catch (error) {
        console.error("[shell] grabbing", chord, error);
      }
    }
    const unlisten = domicile.keyboard.on("shortcut", ({ chord }) => pressed(chord));
    return () => {
      unlisten();
      for (const chord of chords) {
        domicile.keyboard.ungrab(chord);
      }
    };
  });

  // The `gestures` option: each runs its shell command, as `send-shell` would,
  // or the view follows it as it goes, where its command can.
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
      gestureRunner(
        gestureLines,
        (words) => {
          runWords(words, undefined)
            .then((result) =>
              result.match({
                Ok: () => undefined,
                Err: (why) => console.error("[shell] gesture", words.join(" "), why),
              }),
            )
            .catch((error: unknown) => console.error("[shell] gesture", words.join(" "), error));
        },
        (words) => followWords(commands, words),
      ),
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

  const commands = commandsOf({
    domicile,
    layout: () => layout,
    screens: () => screens,
    toggleLauncher: () => (isLauncherOpen ? closeLauncher() : openApps()),
    panel: (name) => ({ notifications, cast, downloads, nightLight, monitor })[name],
    media: () => media,
    setLetGoAfter: (ms) => (letGoAfter = ms),
    setSettle: (ms) => (settle = ms),
    theme: deskTheme,
    pickTheme: () => openLauncher([themeSource(deskTheme)], "Colour scheme"),
  });
  const runWords = (words: readonly string[], agent: string | undefined) => runCommandWords(commands, words, agent);
  const runCommand = ({ words, agent }: ShellCommand) => runWords(words, agent);
  // The bar's arrows, as the commands their keys run.
  const step = (to: Step) => runWords([to === "left" || to === "right" ? "focus" : "workspace", to], undefined);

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
  {#if name === "settings"}<Settings theme={deskTheme} onclose={() => layout?.refocus()} />
  {:else if name === "idle"}<Idle onclicked={() => layout?.refocus()} />
  {:else if name === "workspaces"}<Workspaces
      workspaces={layout?.listWorkspaces(screen) ?? []}
      onpick={(number) => layout?.focusWorkspace(number, screen)}
    />
  {:else if name === "keymap"}<Keymap onclicked={() => layout?.refocus()} />
  {:else if name === "navigate"}<Navigate onstep={step} />
  {:else if name === "title"}<WindowTitle />
  {:else if name === "agents"}<Agents onclose={() => layout?.refocus()} />
  {:else if name === "capturing"}<Capturing />
  {:else if name === "monitor"}<Monitor onclose={() => layout?.refocus()} />
  {:else if name === "media"}<Media onclose={() => layout?.refocus()} />
  {:else if name === "volume"}<Volume onclose={() => layout?.refocus()} />
  {:else if name === "drives"}<Drives onclose={() => layout?.refocus()} />
  {:else if name === "network"}<Network onclose={() => layout?.refocus()} />
  {:else if name === "bluetooth"}<Bluetooth onclose={() => layout?.refocus()} />
  {:else if name === "battery"}<Battery />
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
  {:else if name === "clock"}<Clock onclose={() => layout?.refocus()} />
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
    >
      {#if chase}<Chase running={locked.current !== true} />{/if}
    </div>
  {/each}
  <!-- Not inside the main screen's own element: a new main screen moves it,
       and the windows keep their workspaces. -->
  {#if main !== undefined}
    <!-- Not hidden under the lock screen, only covered: the windows keep their
         places for unlock. The layout tells the compositor they are hidden. -->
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
          <span class="slot" class:gone={!mainBar.has("settings")}>
            <Settings theme={deskTheme} onclose={() => layout?.refocus()} />
          </span>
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
          <span class="slot" class:gone={!mainBar.has("navigate")}><Navigate onstep={step} /></span>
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
          <span class="slot" class:gone={!mainBar.has("media")}>
            <Media bind:this={media} onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("volume")}>
            <Volume bind:this={volume} onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("drives")}><Drives onclose={() => layout?.refocus()} /></span>
          <span class="slot" class:gone={!mainBar.has("network")}><Network onclose={() => layout?.refocus()} /></span>
          <span class="slot" class:gone={!mainBar.has("bluetooth")}>
            <Bluetooth onclose={() => layout?.refocus()} />
          </span>
          <span class="slot" class:gone={!mainBar.has("battery")}><Battery /></span>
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
          <span class="slot" class:gone={!mainBar.has("clock")}><Clock onclose={() => layout?.refocus()} /></span>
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
                : app === "patchbay"
                  ? apps.icon("audio-card")
                  : apps.appIcon(app)}
        >
          {#snippet drawOwn(window, hooks)}
            {#if window.kind === "files"}
              <Files start={window.start} {gio} {...hooks} />
            {:else if window.kind === "patchbay"}
              <Patchbay {...hooks} />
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
      <Portals onclose={() => layout?.refocus()} icon={apps.appIcon} {chords} />
      <Lock
        background={lockPicture.url ?? lockscreen}
        onunlock={() => layout?.refocus()}
        onrefused={() => lockChase?.startle()}
      >
        {#if chase}<Chase scope="parent" bind:this={lockChase} />{/if}
        <LockBattery />
        <FieldKeymap />
      </Lock>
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
    scrollbar-color: var(--ui-border-normal) transparent;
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
    background: var(--ui-global-normal-background) center / cover no-repeat;
  }

  .screen,
  .main {
    display: flex;
    flex-direction: column;
    padding: 0 8px;
    box-sizing: border-box;
    container-type: size;
    /* So a position: fixed overlay is placed in this screen, as areaOf in
       @domicile-svelte/svelte expects: container-type has no layout
       containment, and without it fixed is from the desk's corner. */
    contain: layout;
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
    background: var(--ui-global-dark-background);
  }
</style>
