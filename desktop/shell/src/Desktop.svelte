<script lang="ts">
  import { readOptions, watchShellOptions } from "@domicile-desktop/sdk/options";
  import { untrack } from "svelte";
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
  import LockMedia from "@domicile-svelte/bar-media/lock";
  import Power from "@domicile-svelte/bar-power";
  import PowerProfile from "@domicile-svelte/bar-power-profile";
  import { actionsFor } from "@domicile-svelte/bar-power/power";
  import Agents from "@domicile-svelte/bar-agents";
  import Microphone from "@domicile-svelte/bar-privacy";
  import Camera from "@domicile-svelte/bar-privacy/camera";
  import Capturing from "@domicile-svelte/bar-privacy/capturing";
  import WindowTitle from "@domicile-svelte/bar-window-title";
  import Workspaces from "@domicile-svelte/bar-workspaces";
  import { Files } from "@domicile-svelte/files";
  import { Patchbay } from "@domicile-svelte/patchbay";
  import { Explorer, grabChords, resolve, type Table } from "@domicile-svelte/keybinds";
  import {
    appsSource,
    calcSource,
    filesSource,
    installedSource,
    joined,
    Launcher,
    matching,
    rankedByUse,
    readUses,
    type Source,
    typedPath,
  } from "@domicile-svelte/launcher";
  import { Lock } from "@domicile-svelte/lock";
  import PictureInPicture from "@domicile-svelte/pip";
  import { picture, Portals } from "@domicile-svelte/portals";
  import {
    deskArea,
    failed,
    grabGestures,
    provideKeyboard,
    runWords as runCommandWords,
    serveCommands,
    useDomicile,
    watch,
    windowsHome,
  } from "@domicile-svelte/svelte";
  import {
    applyThemeChanges,
    type DeskTheme,
    followDeskTheme,
    fontChanges,
    type Fonts,
    fontsOf,
    propertiesOf,
    PublishedTokens,
    schemeNamed,
    textSizeChange,
    tokensOf,
  } from "@domicile-svelte/theme";
  import Root from "@domicile-svelte/theme/root";
  import { on } from "svelte/events";
  import {
    addressOf,
    Bookmarks,
    provideBookmarks,
    provideGrants,
    providePageBar,
    provideSearch,
    stateWriter,
  } from "@domicile-svelte/browser";
  import {
    type FloatRule,
    focusNewWindows,
    frameTrace,
    parseRules,
    provideWindowManager,
    Scrolling,
  } from "@domicile-svelte/windows";

  // Inlined, so the bundle needs no asset served beside it. Traced with
  // potrace, a layer per color, from swaylock's picture in croshome
  // (hosts/shitbox/lockscreen.jpg), so it is sharp at any size.
  import lockscreen from "./assets/lockscreen.svg?inline";
  import { commandsOf, followWords } from "./commands";
  import { keysOf } from "./keys";
  import { lineEdit } from "./line-keys";
  import { options } from "./options";
  import { listSetting, parseScreens, roomOf, type Screen, type ScreenRule, screensOf, sideOrder } from "./screens";
  import { gestureRunner, type GestureLine, grabsOf, parseGestures } from "./gestures";
  import Navigate, { type Step } from "./Navigate.svelte";
  import { browserApps, openOwnApp, OWN_APPS, ownApp, temporaryPartition } from "./own-apps";
  import { themeSource } from "./theme-picker";

  const domicile = useDomicile();
  $effect(() => focusNewWindows(domicile.windows));

  let fonts = $state<Fonts>({
    text: options.font.default,
    mono: options.monoFont.default,
    scale: options.textScale.default,
  });
  let appFonts = $state(options.appFonts.default);
  const deskTheme: DeskTheme = followDeskTheme(
    domicile,
    () => fonts,
    () => published.file,
  );
  // Apps wear the shell's colours and fonts through its `theme` option, which
  // the settings portal serves them. The config file's own tokens win.
  const published = new PublishedTokens(domicile, () => tokensOf(deskTheme.theme, fontsOf(fonts)));
  // The text font as it is named: the bar's own is a fixed-width one with the
  // icons, which no other app wants for its text.
  applyThemeChanges(domicile, () => [
    ...fontChanges({ text: fonts.text, mono: fontsOf(fonts).mono }, appFonts),
    textSizeChange(fonts),
  ]);
  // ~/.local/state/domicile-svelte/theme.json, for programs that paint in the
  // desk's colours, such as a browser extension's native messaging host.
  const saveTheme = stateWriter(domicile.files, domicile.session, "theme.json", (error) =>
    console.error("[theme]", error),
  );
  $effect(() => {
    const { slug, variant } = deskTheme.theme;
    saveTheme(JSON.stringify({ slug, variant, properties: propertiesOf(deskTheme.theme) }));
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
    return on(document, "keydown", edit, { capture: true });
  });

  const pageBar = providePageBar();
  const search = provideSearch();
  const bookmarks = provideBookmarks(new Bookmarks(domicile.files, domicile.session));
  let tabWidth = $state(options.tabWidth.default);
  let gio = $state(options.gio.default);
  let chase = $state(options.chase.default);
  let lockChase = $state<ReturnType<typeof Chase>>();
  let nightLightOptions = $state(readOptions(options, undefined).values.nightLight);
  let floatRules = $state.raw<FloatRule[]>([]);
  let screenRules = $state.raw<ScreenRule[]>([]);
  let gestureLines = $state.raw<GestureLine[]>([]);
  $effect(() =>
    watchShellOptions(domicile, options, (values) => {
      deskTheme.configured = values.scheme;
      if (schemeNamed(values.scheme) === undefined) {
        console.error("[theme] no scheme named", values.scheme, "in tinted-theming's; wearing", deskTheme.worn);
      }
      fonts = { text: values.font, mono: values.monoFont, scale: values.textScale };
      appFonts = values.appFonts;
      search.engine = values.search;
      apps.omit = values.omitApps;
      search.suggestions = values.suggest;
      tabWidth = values.tabWidth;
      nightLightOptions = values.nightLight;
      gio = values.gio;
      chase = values.chase;
      wallpaperPath = values.wallpaper;
      wallpaperFit = values.wallpaperFit;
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
      // Every option change comes here; a new list restarts the runner, which
      // cancels a gesture under way.
      if (JSON.stringify(gestures.bindings) !== JSON.stringify(untrack(() => gestureLines))) {
        gestureLines = gestures.bindings;
      }
      for (const line of gestures.bad) {
        console.error("[shell] a gestures line that is not GESTURE COMMAND...:", line);
      }
    }),
  );
  const layout = provideWindowManager();
  // The shell's surfaces claim the keys from the windows, and give them back as they close.
  provideKeyboard(windowsHome(domicile.windows, () => layout.refocus()));

  const displays = watch(domicile.displays, "change", () => domicile.displays.list);
  const screens = $derived(screensOf(displays.current, screenRules, deskArea()));
  const main = $derived(screens.find(({ role }) => role === "main"));
  const locked = watch(domicile.session, "lockchange", () => domicile.session.locked);
  // In the order the bar shows them.
  const LEFT = ["settings", "idle", "workspaces", "keymap", "navigate"];
  const RIGHT = [
    "agents",
    "capturing",
    "camera",
    "microphone",
    "monitor",
    "media",
    "volume",
    "drives",
    "network",
    "bluetooth",
    "battery",
    "power-profile",
    "night-light",
    "downloads",
    "extensions",
    "tray",
    "cast",
    "notifications",
    "clock",
    "power",
  ];
  const barOf = (screen: Screen): readonly string[] => listSetting(screen, "bar", [...LEFT, "title", ...RIGHT]);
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
  provideGrants().nameOf = apps.nameAt;
  const homeFiles = filesSource(domicile, apps, (path) => openOwnApp(layout, "files", path));
  const profiles = watch(domicile.browser, "profilesChange", () => domicile.browser.profiles);
  const browserOpener = {
    inProfile: (profile: string) => domicile.browser.open("about:blank", { profile }),
    temporary: () => domicile.browser.open("about:blank", { partition: temporaryPartition(crypto.randomUUID()) }),
  };
  // Opening `url` some other way: in each browser profile, or a temporary window.
  const openedElsewhere = (url: string) =>
    browserApps(
      profiles.current,
      {
        inProfile: (profile) => domicile.browser.open(url, { profile }),
        temporary: () => domicile.browser.open(url, { partition: temporaryPartition(crypto.randomUUID()) }),
      },
      apps.icon("web-browser"),
    ).map(({ key, name, comment, icon, run }) => ({ key: `${key}:${url}`, label: name, detail: comment, icon, run }));
  const ownApps = appsSource(() => [
    ...OWN_APPS.map((app) => ({
      key: `own:${app.kind}`,
      name: app.name,
      comment: app.comment,
      icon: apps.icon(app.icon),
      keywords: app.keywords,
      run: () => openOwnApp(layout, app.kind),
    })),
    ...browserApps(profiles.current, browserOpener, apps.icon("web-browser")),
  ]);

  // What applications set through the Wallpaper portal.
  const wallpaper = watch(domicile.portals, "change", () => domicile.portals.wallpaper);
  let wallpaperPath = $state(options.wallpaper.default);
  let wallpaperFit = $state(options.wallpaperFit.default);
  const background = picture(() => wallpaper.current?.background ?? (wallpaperPath === "" ? undefined : wallpaperPath));
  // A centred picture's width, as a part of the screen's shorter side: a tall screen draws it as small as a wide one.
  const CENTRED = 0.6;
  // A portal's picture is an app's choice of photo: it fills the screen.
  const centred = $derived(wallpaper.current?.background === undefined && wallpaperFit === "centred");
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
              alternatives: { title: "Open in", items: () => Promise.resolve(openedElsewhere(address.url)) },
            },
          ];
    },
  };

  const windowList: Source = {
    search: (query) =>
      matching(layout.listing(), query, (window) => [window.title, window.app]).map((window) => ({
        key: `window:${window.key}`,
        label: window.title,
        detail: window.parked ? `${window.app} · parked` : window.app,
        private: window.private,
        icon: window.app === "browser" ? apps.icon("web-browser") : apps.appIcon(window.app),
        run: () => layout.show(window.key),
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

  const calculator = calcSource(() => apps.icon("accessories-calculator"));
  const usedApps = rankedByUse(joined(apps, ownApps), {
    read: () => readUses(localStorage.getItem("launcher-uses")),
    write: (uses) => localStorage.setItem("launcher-uses", JSON.stringify(uses)),
  });

  const powerActions: Source = {
    search: (query) =>
      actionsFor(query).map((action) => ({
        key: `power:${action.id}`,
        label: action.label,
        detail: "power",
        run: () => power?.ask(action.id),
      })),
  };

  const copies: Source = {
    search: (query) =>
      matching(domicile.clipboard.entries ?? [], query, ({ preview }) => [preview]).map((entry) => ({
        key: `copy:${entry.id}`,
        label: entry.preview,
        detail: entry.current ? "on the clipboard" : "",
        icon: entry.thumbnail,
        run: () => domicile.clipboard.copy(entry.id),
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
  let power = $state<ReturnType<typeof Power>>();
  let notifications = $state<ReturnType<typeof Notifications>>();

  // Kept while closed: the launcher still reads its sources as it goes.
  let launcher = $state.raw<{ sources: Source[]; placeholder: string }>({ sources: [], placeholder: "" });
  let isLauncherOpen = $state(false);
  const openLauncher = (sources: Source[], placeholder: string) => {
    launcher = { sources, placeholder };
    isLauncherOpen = true;
  };
  const openApps = () => {
    apps.reload();
    openLauncher(
      [calculator, usedApps, powerActions, bookmarked, homeFiles, web],
      "Run an app, or open a file or an address",
    );
  };
  const closeLauncher = () => {
    isLauncherOpen = false;
  };

  const keys = keysOf({
    domicile,
    layout,
    openApps,
    findWindow: () => {
      // Window rows take their app's icon from the entries.
      apps.reload();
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
  const openTables = (): Table[] => (layout.isOverview() ? [{ name: "overview" }] : []);

  // The keybinding explorer. While it is open, a grabbed chord is shown in it
  // rather than run, except its own, which closes it.
  let explorer = $state<ReturnType<typeof Explorer>>();
  let isExplorerOpen = $state(false);
  const toggleExplorer = () => {
    isExplorerOpen = !isExplorerOpen;
  };
  const closeExplorer = () => {
    isExplorerOpen = false;
  };
  const pressed = (chord: string) => {
    if (isExplorerOpen && chord !== "Meta+Shift+space") {
      explorer?.heard(chord);
    } else {
      // Looked up at its turn: a chord pressed while Meta+o waits behind a
      // rearrange must find the overview's table.
      layout.inTurn(() => resolve(keys, chord, openTables())?.run());
    }
  };

  const chordGrabs = chords.map((chord) => ({ chord, whileInhibited: inhibited.has(chord) }));
  $effect(() => grabChords(domicile.keyboard, chordGrabs, pressed));

  // The `gestures` option: each runs its shell command, as `send-shell` would,
  // or the view follows it as it goes, where its command can.
  $effect(() => {
    const runner = gestureRunner(
      gestureLines,
      (words) => {
        runWords(words, undefined)
          .then((result) =>
            result.match({
              Ok: () => undefined,
              Err: failed("[shell] gesture", words.join(" ")),
            }),
          )
          .catch(failed("[shell] gesture", words.join(" ")));
      },
      (words) => followWords(commands, words),
    );
    const ungrab = grabGestures(domicile.gestures, grabsOf(gestureLines), runner);
    return () => {
      ungrab();
      runner.cancel();
    };
  });

  // How long tiles take to ease into a new box; `settle-ms` slows it down to
  // watch it.
  let settle = $state(220);
  // `let-go-ms`, as `settle-ms`.
  let letGoAfter = $state(5 * 60_000);

  const commands = commandsOf({
    domicile,
    layout,
    screens: () => screens,
    toggleLauncher: () => (isLauncherOpen ? closeLauncher() : openApps()),
    panel: (name) => ({ notifications, cast, downloads, nightLight, monitor })[name],
    media: () => media,
    setLetGoAfter: (ms) => (letGoAfter = ms),
    setSettle: (ms) => (settle = ms),
    trace: frameTrace,
    theme: deskTheme,
    pickTheme: () => openLauncher([themeSource(deskTheme)], "Colour scheme"),
  });
  const runWords = (words: readonly string[], agent: string | undefined) => runCommandWords(commands, words, agent);
  // The bar's arrows, as the commands their keys run.
  const step = (to: Step) =>
    runWords(to === "close" ? ["close"] : [to === "left" || to === "right" ? "focus" : "workspace", to], undefined);

  $effect(() => serveCommands(domicile.shell, commands));
</script>

<Root />

<!-- One bar item, on screen `screen`. The main screen's are the ones keys and
     commands act through, such as the volume keys, so only they bind. -->
{#snippet item(name: string, screen: string, isMain: boolean)}
  {#if name === "settings"}<Settings theme={deskTheme} />
  {:else if name === "idle"}<Idle onclicked={() => layout.refocus()} />
  {:else if name === "workspaces"}<Workspaces
      workspaces={layout.listWorkspaces(screen)}
      onpick={(number) => layout.focusWorkspace(number, screen)}
    />
  {:else if name === "keymap"}<Keymap
      bind:this={() => keymap, (bound) => isMain && (keymap = bound)}
      onclicked={() => layout.refocus()}
    />
  {:else if name === "navigate"}<Navigate onstep={step} />
  {:else if name === "agents"}<Agents />
  {:else if name === "capturing"}<Capturing />
  {:else if name === "camera"}<Camera />
  {:else if name === "microphone"}<Microphone />
  {:else if name === "power-profile"}<PowerProfile toasts={isMain} />
  {:else if name === "monitor"}<Monitor bind:this={() => monitor, (bound) => isMain && (monitor = bound)} />
  {:else if name === "media"}<Media bind:this={() => media, (bound) => isMain && (media = bound)} toasts={isMain} />
  {:else if name === "volume"}<Volume bind:this={() => volume, (bound) => isMain && (volume = bound)} />
  {:else if name === "drives"}<Drives />
  {:else if name === "network"}<Network toasts={isMain} />
  {:else if name === "bluetooth"}<Bluetooth toasts={isMain} />
  {:else if name === "battery"}<Battery warn={isMain} />
  {:else if name === "night-light"}<NightLight
      bind:this={() => nightLight, (bound) => isMain && (nightLight = bound)}
      options={nightLightOptions}
      onclicked={() => layout.refocus()}
    />
  {:else if name === "downloads"}<Downloads bind:this={() => downloads, (bound) => isMain && (downloads = bound)} />
  {:else if name === "extensions"}<Extensions />
  {:else if name === "tray"}<Tray icon={apps.icon} />
  {:else if name === "cast"}<Cast
      bind:this={() => cast, (bound) => isMain && (cast = bound)}
      oncasting={(casting) => isMain && (isCasting = casting)}
    />
  {:else if name === "notifications"}<!-- Toasts once, from the main screen's. --><Notifications
      bind:this={() => notifications, (bound) => isMain && (notifications = bound)}
      quiet={!isMain || isCasting}
      onshow={(id) => void layout.show(`browser:${id}`)}
    />
  {:else if name === "clock"}<Clock />
  {:else if name === "power"}<Power bind:this={() => power, (bound) => isMain && (power = bound)} />
  {/if}
{/snippet}

<!-- On the main screen every item stays mounted, shown or not, for the keys
     and commands that act through it. -->
{#snippet items(names: readonly string[], screen: Screen, shown: ReadonlySet<string>)}
  {#each names as name (name)}
    {#if screen.role === "main"}
      <span class={["slot", { gone: !shown.has(name) }]}>{@render item(name, screen.name, true)}</span>
    {:else if shown.has(name)}
      {@render item(name, screen.name, false)}
    {/if}
  {/each}
{/snippet}

<!-- The same bar on every screen. The focused browser window's controls go
     to the bar of the screen that has the focus, so Ctrl+L edits the address
     there. -->
{#snippet bar(screen: Screen)}
  {const listed = $derived(barOf(screen))}
  {const shown = $derived(new Set(listed))}
  <Bar>
    {#snippet left()}{@render items(sideOrder(LEFT, listed), screen, shown)}{/snippet}
    {#snippet center()}
      {#if pageBar.controls !== undefined && layout.focusedScreen() === screen.name}{@render pageBar.controls()}
      {:else if shown.has("title")}<WindowTitle />{/if}
    {/snippet}
    {#snippet right()}{@render items(sideOrder(RIGHT, listed), screen, shown)}{/snippet}
  </Bar>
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
      style:background-size={centred
        ? `${Math.round(Math.min(screen.width, screen.height) * CENTRED)}px auto`
        : undefined}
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
      {@render bar(main)}
      <!-- From the page's corner: every screen's windows are drawn here. -->
      <div class="windows" style:left="{-main.x}px" style:top="{-main.y}px">
        <Scrolling
          screens={places}
          {settle}
          {letGoAfter}
          {tabWidth}
          {floatRules}
          iconOf={(app) =>
            app === "browser" ? apps.icon("web-browser") : (apps.icon(ownApp(app)?.icon) ?? apps.appIcon(app))}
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
      <PictureInPicture onclose={() => layout.refocus()} />
      <CaptivePortal />

      {#if isLauncherOpen}
        <!-- Opened again, it starts from an empty query. -->
        {#key launcher}
          <Launcher sources={launcher.sources} placeholder={launcher.placeholder} onclose={closeLauncher} />
        {/key}
      {/if}
      {#if isExplorerOpen}
        <Explorer bind:this={explorer} bindings={keys} onclose={closeExplorer} />
      {/if}
      <Portals icon={apps.appIcon} {chords} />
      <Lock background={lockPicture.url ?? lockscreen} onrefused={() => lockChase?.startle()}>
        {#if chase}<Chase scope="parent" bind:this={lockChase} />{/if}
        <LockBattery />
        <FieldKeymap />
        <LockMedia />
      </Lock>
    </div>
  {/if}
  {#each screens.filter(({ role }) => role === "off") as screen (screen.name)}
    <div
      class="screen"
      data-screen={screen.name}
      style:left="{screen.x}px"
      style:top="{screen.y}px"
      style:width="{screen.width}px"
      style:height="{screen.height}px"
    >
      <!-- A fullscreen window there covers it. -->
      {#if layout.coveredScreen() !== screen.name}
        {@render bar(screen)}
      {/if}
      {#if locked.current !== false}
        <!-- The lock picture, fitted to this screen; the field is on the main one. -->
        <div class="blank" style:background-image={`url("${lockPicture.url ?? lockscreen}")`}></div>
      {/if}
    </div>
  {/each}
</div>

<style>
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
    /* So a position: fixed overlay is placed in this screen, as toScreen in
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
  /* As the lock screen's picture: whole, in the middle, on black. */
  .blank {
    position: absolute;
    inset: 0;
    z-index: var(--layer-lock);
    background: #000 center / contain no-repeat;
  }
</style>
