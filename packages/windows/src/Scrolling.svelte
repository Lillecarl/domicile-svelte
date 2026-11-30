<!--
  Windows in columns on a strip that scrolls to keep the focused column in
  view, as niri lays them out. Native windows and browser windows tile
  alike; a browser window that asked for a size (an extension's popup window,
  a page's sized window.open) floats over the strip at that size, as does a
  dialog and a client window a `floatRules` rule matches. `toggleFloating`
  floats or tiles the active window; Meta+drag moves a float and
  Meta+right-drag resizes it.

  A parked window keeps running off the strip, as a background tab does, until
  `show` brings it back beside the active window.

  Bind keys to `move`, `close`, `park`, `refocus` and niri's column actions
  (`consumeOrExpel`, `maximize`, `cycleWidth` and the rest); `listing` and
  `show` serve a window switcher. A cell of a column can stack windows as
  tabs under a strip of their titles: `stackOrUnstack`, `pullIntoStack`,
  `unstack`, `focusTab`, `focusNthTab` and `moveTab`. `toggleOverview` draws it all smaller, parked
  windows too, to pick and move windows in.

  The strips are in workspaces, one under the other, as niri's: `focusWorkspace`
  and `moveToWorkspace`. Each of `screens` has its own, as each of niri's
  monitors does: `focusScreen` and `moveToScreen`. The windows are drawn in
  page pixels, each clipped to its screen's room, so the element this is in
  must span the page from its corner.
-->
<script lang="ts" module>
  import type { Box } from "./columns";

  /** A window as a switcher lists it. */
  export type Listed = {
    key: string;
    title: string;
    /** The desktop file ID; an app window's app id; "browser" for another browser window. */
    app: string;
    parked: boolean;
    /** A private browser window: its title is not for agents. */
    private: boolean;
  };

  /** A workspace by its number from 1, the one above or below, or the one shown before. */
  export type WorkspaceTarget = number | "up" | "down" | "previous";

  /** A screen by name: its box on the page, and the room in it the windows have. The first is home. */
  export type ScreenPlace = { name: string; box: Box; room: Box };

  /** A window the shell draws itself, such as a file browser: `kind` says which, `start` where it opens. */
  export type OwnWindow = { key: string; kind: string; start: string; title: string };

  /** What an own window's drawing is told and may do. */
  export type OwnWindowHooks = {
    /** Whether it has the keyboard. */
    active: boolean;
    /** It shows something else now: its title for the tab strip and the switcher. */
    ontitle: (title: string) => void;
    /** It asks to be closed. */
    onclose: () => void;
    /** It was clicked or took focus: make it the active window. */
    onfocus: () => void;
  };
</script>

<script lang="ts">
  import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
  import { type PortalAnswer, PortalAnswerKind } from "@domicile-desktop/sdk/portal";
  import { PreviewedWindow } from "@domicile-desktop/sdk/previewed-window";
  import { WEBVIEW_GUEST_KEYDOWN_EVENT, WEBVIEW_GUEST_KEYUP_EVENT } from "@domicile-desktop/sdk/webview-element";
  import { type Entry, Menu } from "@domicile-svelte/menu";
  import { FileChooser } from "@domicile-svelte/portals";
  import { WindowRequestKind, WindowState } from "@domicile-desktop/sdk/window-state";
  import { areaOf, fromListening, useDomicile, watch } from "@domicile-svelte/svelte";
  import { type Snippet, tick, untrack } from "svelte";
  import { MediaQuery, SvelteMap, SvelteSet } from "svelte/reactivity";
  import { innerHeight, innerWidth } from "svelte/reactivity/window";

  import BrowserWindow from "./BrowserWindow.svelte";
  import {
    center as centered,
    type Columns,
    columnOf,
    consume as consumed,
    consumeOrExpel as consumedOrExpelled,
    type Direction,
    edge,
    expel as expelled,
    filled,
    moveColumn as columnMoved,
    moveTab as tabMoved,
    moveWindow as windowMoved,
    neighbor,
    nextPreset,
    nthTab,
    pullIntoStack as pulledIn,
    scrollTo,
    setFull,
    spans,
    type Stack,
    stackOrUnstack as stackedOrUnstacked,
    stacksIn,
    stripHeight,
    successor,
    tabBeside,
    toFront,
    toggleFull,
    unstack as unstacked,
  } from "./columns";
  import {
    boundsOf,
    clampPan,
    type Drop,
    dropAt,
    markOf,
    panTo,
    parkedRow,
    ROW_GAP,
    type Size,
    turned,
    zoomFor,
  } from "./overview";
  import { chooserOf } from "./page-files";
  import { confinedTo, confineFor, followPointerLock } from "./pointer";
  import { type FloatRule, floatSize, opensFloating, resized } from "./floating";
  import { popupsOf } from "./popups";
  import Sleeper from "./Sleeper.svelte";
  import { argvOf, claimed, type Starting } from "./native";
  import { readSession, sessionWriter } from "./session-file";
  import { type OpenPage, recordable, samePage, tabShowing } from "./visits";
  import { BrowsingHistory, provideHistory } from "./visits.svelte";
  import { type Asleep, parseSession, renamed, restored, savedOf, sessionOf, sleeperOf } from "./session";
  import {
    droppedIn,
    emptyWorkspace,
    isEmpty,
    mapColumns,
    movedTo,
    movedToNewFirst,
    placeAll,
    rowAt,
    rowsOf,
    screenOf,
    synced,
    tidied,
    widest,
    windowsOf,
    workspaceOf,
    type Workspaces,
  } from "./workspaces";

  const {
    width = 1 / 2,
    presets = [1 / 3, 1 / 2, 2 / 3],
    gap = 8,
    settle = 220,
    letGoAfter = 5 * 60_000,
    warps = false,
    iconOf = () => undefined,
    tabWidth = 120,
    drawOwn,
    floatRules = [],
    screens: placed = [],
  }: {
    /** Where windows go. None: one screen, the size of the window. */
    screens?: readonly ScreenPlace[];
    /** Client windows that open floating, besides dialogs. */
    floatRules?: readonly FloatRule[];
    /** Draws a window the shell opened with `openOwn`, by its kind. */
    drawOwn?: Snippet<[OwnWindow, OwnWindowHooks]>;
    /** The narrowest a stack's tab gets, in pixels; past it, the strip takes another row. */
    tabWidth?: number;
    /** The icon of an app by its desktop file ID or app id, or of "browser", for a stack's tabs. */
    iconOf?: (app: string) => string | undefined;
    /** Whether the pointer goes to a window focused from the keyboard, as niri's warp-mouse-to-focus. */
    warps?: boolean;
    /** How long a tile takes to ease into a new box, in milliseconds. */
    settle?: number;
    /** How long a page is out of view before the engine may unload it, in milliseconds. */
    letGoAfter?: number;
    /** A new column's width, as a proportion of the view's. */
    width?: number;
    /** The widths `cycleWidth` steps through, narrowest first. */
    presets?: readonly number[];
    gap?: number;
  } = $props();

  const { browser, capture, extensions, files, pointer, processes, session: lock, windows } = useDomicile();
  const list = watch(windows, "change", () => windows.list);
  const focused = watch(windows, "focuschange", () => windows.focused);
  const listed = watch(browser, "change", () => browser.windows);
  // An Electron app's hidden window is as good as closed until it is shown.
  const visible = $derived(listed.current?.filter((page) => !page.isHidden));
  const pages = {
    get current() {
      return visible;
    },
  };

  // Every address a browser window reaches, links followed in its page too,
  // for the address bar to suggest. Not a private window's, nor an app's.
  const browsing = provideHistory(new BrowsingHistory(files, lock));
  // What each window showed last: a new address counts as a visit, a new title
  // for it does not. Windows open before this shell were counted already.
  const lastSeen = new Map<string, { url: string; title: string }>();
  let firstList = true;
  $effect(() => {
    const now = listed.current;
    if (now === undefined) {
      return;
    }
    untrack(() => {
      for (const page of now) {
        const was = lastSeen.get(page.id);
        if (
          page.isPrivate ||
          page.isApp ||
          !recordable(page.url) ||
          (was?.url === page.url && was.title === page.title)
        ) {
          continue;
        }
        browsing.record(page.url, page.title, was === undefined ? !firstList : was.url !== page.url);
        lastSeen.set(page.id, { url: page.url, title: page.title });
      }
      for (const id of lastSeen.keys()) {
        if (!now.some((page) => page.id === id)) {
          lastSeen.delete(id);
        }
      }
      firstList = false;
    });
  });

  // A browser window's key; a native window's is its appId.
  const keyOf = (page: Page) => `browser:${page.id}`;
  /** Whether `key` is a private page's: what shows its title is marked for agents never to see. */
  const isPrivateKey = (key: string) => (pages.current ?? []).some((page) => keyOf(page) === key && page.isPrivate);
  const openPageOf = (page: Page): OpenPage => ({
    key: keyOf(page),
    url: page.url,
    profile: page.profile,
    isPrivate: page.isPrivate,
  });
  // What the address bar may switch to: pages, not apps.
  const openPages = $derived((pages.current ?? []).filter((page) => !page.isApp).map(openPageOf));
  const floats = (page: Page) => page.width > 0 || page.height > 0;

  // Menus and tooltips have a parent, and are drawn over it.
  const apps = $derived(list.current.filter((window) => window.parent === undefined));

  // `toggleFloating`'s choice for a window, over how it opened.
  const floatChoice = new SvelteMap<string, boolean>();
  // Whether each client window opened floating, decided at its first frame:
  // a rule's title is the one it has then.
  const openedFloating = new SvelteMap<string, boolean>();
  const isFloatKey = (key: string): boolean => {
    const chosen = floatChoice.get(key);
    if (chosen !== undefined) {
      return chosen;
    }
    const page = (pages.current ?? []).find((each) => keyOf(each) === key);
    if (page !== undefined) {
      return floats(page);
    }
    const window = apps.find((each) => each.appId === key);
    return openedFloating.get(key) ?? (window !== undefined && opensFloating(window, floatRules));
  };
  $effect(() => {
    for (const window of apps) {
      if (window.width !== null && !openedFloating.has(window.appId)) {
        openedFloating.set(window.appId, opensFloating(window, floatRules));
      }
    }
  });
  const tiledPages = $derived((pages.current ?? []).filter((page) => !isFloatKey(keyOf(page))));

  // With no screens given, one the window's size.
  const whole = (): ScreenPlace => {
    const box = { x: 0, y: 0, width: innerWidth.current ?? 0, height: innerHeight.current ?? 0 };
    return { name: "page", box, room: box };
  };
  const screens = $derived(placed.length === 0 ? [whole()] : placed);
  const names = $derived(screens.map(({ name }) => name));
  const placeOf = (screen: string | undefined): ScreenPlace =>
    screens.find(({ name }) => name === screen) ?? screens[0] ?? whole();
  const roomOf = (screen: string | undefined): Box => placeOf(screen).room;

  // svelte-ignore state_referenced_locally
  let workspaces = $state.raw<Workspaces>([emptyWorkspace(1, names[0] ?? "page")]);
  // The workspaces as the last sync found them, with the windows it dropped:
  // where a closed window was, for the one that takes its place.
  let placedBefore: Workspaces = [];
  // The workspace each screen shows, the screen with the keyboard, and the
  // workspace shown before, by id.
  const shownOn = new SvelteMap<string, number>();
  let screenHere = $state<string>();
  const here = $derived(screenHere !== undefined && names.includes(screenHere) ? screenHere : (names[0] ?? "page"));
  const firstOn = (screen: string) => workspaces.find((each) => each.screen === screen)?.id;
  const shown = $derived(shownOn.get(here) ?? firstOn(here) ?? 1);
  let shownBefore: number | undefined;
  const screenOfKey = (key: string | undefined) => screenOf(workspaces, workspaceOf(workspaces, key));
  // Each agent seat's own workspace, by id: the windows it opens open there,
  // off the user's.
  const agentWorkspaces = new Map<string, number>();
  const columns = $derived(workspaces.find(({ id }) => id === shown)?.columns ?? []);
  // The room of the screen with the keyboard.
  const area = $derived(roomOf(here));
  const viewWidth = $derived(area.width);
  const viewHeight = $derived(area.height);
  // The page's, which the view spans.
  let pageWidth = $state(0);
  let pageHeight = $state(0);
  const scrolls = new SvelteMap<number, number>();
  const scroll = $derived(scrolls.get(shown) ?? 0);
  // A row of a stack's tab strip, and the space between tabs.
  const TAB_ROW = 28;
  const TAB_GAP = 2;
  const sizesOf = (screen: string) => {
    const { width, height } = roomOf(screen);
    return { view: width, gap, height, tabs: { row: TAB_ROW, least: tabWidth, gap: TAB_GAP } };
  };
  const sizes = $derived(sizesOf(here));
  const across = $derived(spans(columns, sizes));

  // The window that holds the keyboard, or held it last while shell UI (a
  // popup, a launcher) has it. Native focus reports itself; a browser window
  // is the shell's own page, so the shell tracks it here.
  let active = $state<string>();
  // bind:this sets a closed page's entry to null.
  const frames: Record<string, BrowserWindow | null> = {};
  // Oldest first. A closed window's key stays until it is shown or parked
  // again; `listing` leaves it out.
  let parked = $state<string[]>([]);
  // What each was sized when it was parked: shown again at that, its client
  // need not draw anew.
  const parkedSizes: Record<string, Size> = {};
  let overview = $state(false);
  // The part of the view's height that an empty workspace takes in the overview.
  const EMPTY = 0.2;
  // Each screen's, down from its room's top; the overview spreads the one it shows.
  const rows = $derived(
    new Map(
      names.flatMap((name) => {
        const { height } = roomOf(name);
        const wide = overview && name === here;
        return [
          ...rowsOf(
            workspaces.filter((each) => each.screen === name),
            shownOn.get(name) ?? -1,
            { height, gap: wide ? ROW_GAP : gap, empty: wide ? height * EMPTY : height },
          ),
        ];
      }),
    ),
  );
  const rowsHere = $derived(new Map([...rows].filter(([id]) => screenOf(workspaces, id) === here)));
  // In page pixels and the shown strip's `scroll`: each screen's strip as its
  // own scroll leaves it, in its room. The overview draws every strip of its
  // screen from the same edge.
  const boxes = $derived(
    placeAll(workspaces, sizesOf, rows, (each) => {
      const { x, y } = roomOf(each.screen);
      return { x: x + (overview ? 0 : scroll - (scrolls.get(each.id) ?? 0)), y };
    }),
  );
  const stacks = $derived(workspaces.flatMap(({ columns }) => stacksIn(columns)));
  // The tabs of a stack that do not show. Each keeps its size, so showing it
  // asks its client for nothing.
  const behind = $derived(new Set(stacks.flatMap(({ tabs, front }) => tabs.filter((tab) => tab !== front))));
  const tabStrips = $derived(
    stacks.flatMap((stack): { stack: Stack; box: Box }[] => {
      const box = boxes.get(stack.front);
      const height = stripHeight(stack.tabs.length, box?.width ?? 0, sizes.tabs);
      return box === undefined ? [] : [{ stack, box: { ...box, y: box.y - height, height } }];
    }),
  );
  // `show` is shown on its screen, which takes the keyboard.
  const setWorkspaces = (next: Workspaces, show = shown) => {
    if (show !== shown) {
      shownBefore = shown;
    }
    const on = screenOf(next, show) ?? here;
    shownOn.set(on, show);
    screenHere = on;
    const kept = new Set(names.flatMap((name) => shownOn.get(name) ?? []));
    workspaces = tidied(next, kept, names);
    for (const name of names) {
      const id = shownOn.get(name);
      if (id === undefined || screenOf(workspaces, id) !== name) {
        const first = firstOn(name);
        if (first !== undefined) {
          shownOn.set(name, first);
        }
      }
    }
    if (!workspaces.some(({ id }) => id === shownBefore)) {
      shownBefore = undefined;
    }
  };
  // A screen that comes or goes: each has its own workspaces.
  $effect(() => {
    void names;
    untrack(() => setWorkspaces(workspaces));
  });
  // Fullscreen windows. One fills the screen while it is the active window,
  // and keeps its place on the strip.
  const fullscreen = new SvelteSet<string>();
  const covering = $derived(!overview && active !== undefined && fullscreen.has(active) ? active : undefined);
  // The last session's pages, until each is opened again.
  let asleep = $state.raw<Asleep[]>([]);
  // Asked to open, and not listed yet.
  const waking = new Map<string, ReturnType<typeof setTimeout>>();
  // Woken by the shell, so they take no keyboard they did not have.
  const quiet = new Set<string>();
  // The windows that held the keyboard, most recent first. A closed one goes;
  // a parked one stays, for when it is shown again.
  let history: string[] = [];
  let present: string[] = [];
  let seen: Set<string> | undefined;

  const WAKE_LIMIT_MS = 10_000;
  const wake = (key: string) => {
    const page = asleep.find((each) => each.key === key);
    if (page === undefined || waking.has(key)) {
      return;
    }
    // One that never opens may be asked for again.
    waking.set(
      key,
      setTimeout(() => waking.delete(key), WAKE_LIMIT_MS),
    );
    const { url, profile, isApp, appId } = page;
    if (isApp) {
      browser.openApp(url, { id: appId, profile });
    } else {
      browser.open(url, { profile });
    }
  };

  const doze = (key: string) => {
    clearTimeout(waking.get(key));
    waking.delete(key);
    asleep = asleep.filter((each) => each.key !== key);
  };

  // `page`'s window, if it is a sleeping page opened again, takes its place.
  const adopt = (page: Page) => {
    const saved = savedOf(page);
    const asked = asleep.filter(({ key }) => waking.has(key));
    // Any other window at a sleeping page's address is a new one, but an app
    // is the app.
    const apps = asleep.filter(({ isApp, appId }) => isApp && appId !== "");
    const sleeper = saved === undefined ? undefined : (sleeperOf(asked, saved) ?? sleeperOf(apps, saved));
    if (sleeper === undefined) {
      return;
    }
    const to = keyOf(page);
    const from = sleeper.key;
    const rename = (key: string) => (key === from ? to : key);
    if (waking.has(from) && active !== from) {
      quiet.add(to);
    }
    doze(from);
    workspaces = workspaces.map((each) => ({ ...each, columns: renamed(each.columns, from, to) }));
    parked = parked.map(rename);
    present = present.map(rename);
    history = history.map(rename);
    if (active === from) {
      active = to;
    }
  };

  // Each native window's command line, by process, to start it again after a
  // restart. Read once: a process's command line does not change.
  const processOf = (window: { pid?: number | undefined; pidfdInode?: number | undefined }) =>
    window.pid === undefined ? undefined : `${window.pid}:${window.pidfdInode ?? ""}`;
  const argvs = new SvelteMap<string, readonly string[]>();
  $effect(() => {
    for (const window of apps) {
      const process = processOf(window);
      if (process === undefined || argvs.has(process)) {
        continue;
      }
      argvs.set(process, []);
      void files.read(`/proc/${window.pid}/cmdline`).then((read) =>
        read.match({
          Ok: (bytes) => {
            argvs.set(process, argvOf(bytes));
          },
          Err: (error) => {
            console.error("[windows] command line of", window.appId, error);
          },
        }),
      );
    }
  });

  // The last session's native windows whose processes were started again,
  // each in its place until a window of its app opens, or for a while.
  let starting = $state.raw<Starting[]>([]);
  const START_LIMIT_MS = 30_000;
  const isStarting = (key: string) => starting.some((each) => each.key === key);
  const stopWaiting = (key: string) => {
    starting = starting.filter((each) => each.key !== key);
  };
  // The windows the shell draws itself, oldest first.
  let own = $state.raw<OwnWindow[]>([]);
  let ownOpened = 0;
  const isOwn = (key: string) => own.some((each) => each.key === key);

  /** Open a window the shell draws, of `kind`, at `start`; it takes the keyboard. */
  export const openOwn = (kind: string, start = "", title = kind) => {
    ownOpened += 1;
    const key = `own:${kind}:${ownOpened}`;
    own = [...own, { key, kind, start, title }];
    // Placed first, beside the window that has the keyboard, as a new page is;
    // focused before that, it would place beside itself: nowhere, so at the end.
    void tick().then(() => focus(key));
  };

  let claimedApps = new Set<string>();
  $effect(() => {
    const now = apps;
    untrack(() => {
      const fresh = now.filter((window) => !claimedApps.has(window.appId));
      claimedApps = new Set(now.map((window) => window.appId));
      for (const window of fresh) {
        const place = claimed(starting, window.desktopId);
        if (place === undefined) {
          continue;
        }
        const { key: from } = place;
        const to = window.appId;
        const rename = (key: string) => (key === from ? to : key);
        stopWaiting(from);
        workspaces = workspaces.map((each) => ({ ...each, columns: renamed(each.columns, from, to) }));
        parked = parked.map(rename);
        history = history.map(rename);
        if (active === from) {
          active = to;
        }
      }
    });
  });

  // A session that cannot be read is not written over.
  let kept = $state.raw<{ text: string | null }>();
  readSession(files, lock)
    .then((text) => (kept = { text }))
    .catch((error: unknown) => console.error("[windows] session", error));
  const write = sessionWriter(files, lock, (error) => console.error("[windows] session", error));
  let resumed = $state(false);
  $effect(() => {
    const current = pages.current;
    const text = kept?.text;
    if (current === undefined || text === undefined) {
      return;
    }
    untrack(() => {
      if (resumed) {
        for (const page of current) {
          if (!seen?.has(keyOf(page))) {
            adopt(page);
          }
        }
        return;
      }
      resumed = true;
      const session = parseSession(text);
      if (session === undefined) {
        return;
      }
      const open = current.flatMap((page) => {
        const saved = savedOf(page);
        return saved === undefined ? [] : [{ key: keyOf(page), page: saved }];
      });
      const last = restored(
        session,
        open,
        apps.map(({ appId, pid, pidfdInode }) => ({ key: appId, pid, pidfdInode })),
      );
      starting = last.starting;
      for (const argv of last.commands) {
        processes.launch(argv);
      }
      setTimeout(() => {
        starting = starting.filter((each) => !last.starting.includes(each));
      }, START_LIMIT_MS);
      const placed = new Set(last.workspaces.flat().flatMap((column) => column.windows));
      asleep = last.asleep;
      parked = [...last.parked, ...parked.filter((key) => !last.parked.includes(key))];
      const here = columns
        .map((column) => ({ ...column, windows: column.windows.filter((key) => !placed.has(key)) }))
        .filter((column) => column.windows.length > 0);
      const strips = last.workspaces.length === 0 ? [[]] : last.workspaces;
      const at = strips[last.at] === undefined ? 0 : last.at;
      const floating = workspaces.flatMap((each) => each.floating);
      const all = strips.map((strip, index) => ({
        ...emptyWorkspace(index + 1, names[0] ?? "page"),
        columns: index === at ? [...strip, ...here] : strip,
        floating: index === at ? floating : [],
      }));
      setWorkspaces(all, workspaceOf(all, active) ?? at + 1);
      shownBefore = undefined;
      // A page has no compositor focus to follow: with none of the windows'
      // own focused, the keyboard goes to the shown workspace's first. Its
      // frame mounts on the next render.
      const first = all[at]?.columns[0]?.windows[0];
      if (active === undefined && first !== undefined) {
        void tick().then(() => {
          if (active === undefined) {
            focus(first);
          }
        });
      }
      // An app notifies, so it runs whether or not it is looked at.
      for (const { key, isApp } of asleep) {
        if (isApp) {
          wake(key);
        }
      }
    });
  });

  // A page the focus rests on is opened, not one it passes over.
  const REST_MS = 300;
  $effect(() => {
    const key = active;
    if (key !== undefined && !overview && asleep.some((each) => each.key === key)) {
      const timer = setTimeout(() => wake(key), REST_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
  });

  const SAVE_MS = 1000;
  const save = () => {
    const open = (pages.current ?? []).flatMap((page): Asleep[] => {
      const saved = savedOf(page);
      return saved === undefined ? [] : [{ ...saved, key: keyOf(page) }];
    });
    const native = apps.map((window) => {
      const process = processOf(window);
      return {
        key: window.appId,
        desktopId: window.desktopId,
        title: window.title,
        pid: window.pid,
        pidfdInode: window.pidfdInode,
        argv: (process === undefined ? undefined : argvs.get(process)) ?? [],
      };
    });
    const strips = {
      workspaces: workspaces.map((each) => each.columns),
      at: workspaces.findIndex(({ id }) => id === shown),
    };
    write(JSON.stringify(sessionOf([...open, ...asleep], native, strips, parked)));
  };
  $effect(() => {
    void [pages.current, asleep, workspaces, shown, parked, apps, argvs.size];
    if (!resumed) {
      return undefined;
    }
    const timer = setTimeout(save, SAVE_MS);
    return () => clearTimeout(timer);
  });

  // The effects below read the state they write untracked: tracked, each
  // write would rerun the effect that made it.
  $effect(() => {
    const now = focused.current;
    if (now !== undefined) {
      active = now;
      // A parked app that takes the keyboard (one asked to open again) comes
      // back.
      untrack(() => {
        // A window that takes the keyboard by itself, as one that opens.
        releasePage();
        overview = false;
        if (parked.includes(now)) {
          parked = parked.filter((key) => key !== now);
        }
      });
    }
  });

  $effect(() => {
    const out = (key: string) => !parked.includes(key);
    const open = {
      tiled: [
        ...apps.map((window) => window.appId).filter((key) => !isFloatKey(key)),
        ...tiledPages.map(keyOf),
        ...asleep.map(({ key }) => key),
        ...starting.map(({ key }) => key),
        ...own.map(({ key }) => key),
      ].filter(out),
      floating: [...(pages.current ?? []).map(keyOf), ...apps.map((window) => window.appId)]
        .filter(isFloatKey)
        .filter(out),
    };
    const at = active;
    const openers = new Map<string, string>(
      tiledPages.flatMap((page) =>
        page.opener === undefined ? [] : [[keyOf(page), `browser:${page.opener}`] as const],
      ),
    );
    // The agent seat that opened each window: a page says so, and an app an
    // agent started is held by its seat when it first shows.
    const agents = new Map<string, string>([
      ...(pages.current ?? []).flatMap((page) =>
        page.agent === undefined ? [] : [[keyOf(page), page.agent] as const],
      ),
      ...apps.flatMap((window) => (window.heldBy === undefined ? [] : [[window.appId, window.heldBy] as const])),
    ]);
    // An agent's workspace that went away, emptied and tidied, is the empty
    // one at the end now: never the user's.
    const homeOf = (key: string): number | undefined => {
      const agent = agents.get(key);
      const id = agent === undefined ? undefined : agentWorkspaces.get(agent);
      if (agent === undefined || id === undefined || workspaces.some((each) => each.id === id)) {
        return id;
      }
      const end = workspaces.at(-1)?.id;
      if (end !== undefined) {
        agentWorkspaces.set(agent, end);
      }
      return end;
    };
    untrack(() => {
      // A page the shell opened as a tab joins the window it was asked for. It
      // is blank until it loads, a new tab's for good.
      const placed = new Set(workspaces.flatMap(windowsOf));
      for (const page of tiledPages) {
        const key = keyOf(page);
        const [asked, ...rest] = tabsAsked;
        if (
          asked !== undefined &&
          !placed.has(key) &&
          !openers.has(key) &&
          (blankPage(page.url) || samePage(page.url, asked.url))
        ) {
          openers.set(key, asked.key);
          tabsAsked = rest;
        }
      }
      placedBefore = workspaces;
      setWorkspaces(synced(workspaces, open, shown, at, width, (key) => openers.get(key), homeOf));
    });
  });

  // The window that takes the keyboard shows in its stack.
  $effect(() => {
    const key = active;
    untrack(() => {
      const id = workspaceOf(workspaces, key);
      const columns = workspaces.find((each) => each.id === id)?.columns;
      if (key === undefined || id === undefined || columns === undefined || toFront(columns, key) === columns) {
        return;
      }
      setWorkspaces(mapColumns(workspaces, id, (now) => toFront(now, key)));
    });
  });

  // The active window's workspace is the one shown.
  $effect.pre(() => {
    const key = active;
    untrack(() => {
      const id = workspaceOf(workspaces, key);
      if (id !== undefined && id !== shown) {
        setWorkspaces(workspaces, id);
      }
    });
  });

  // The active column in view, and the view filled where the strip allows, so
  // a closed or narrowed column leaves no empty space behind. A pre effect, so
  // the scroll reaches the DOM in the same update as the boxes: a later update
  // would settle from a start that already holds the new boxes, and the strip
  // would jump. Not in the overview, which pans instead.
  // Each screen's shown strip, the active column on the one that has it.
  $effect.pre(() => {
    const strips = names.map((name) => {
      const id = shownOn.get(name);
      const strip = spans(workspaces.find((each) => each.id === id)?.columns ?? [], sizesOf(name));
      return { id, strip, view: roomOf(name).width };
    });
    const span = across[columnOf(columns, active)];
    if (!overview) {
      untrack(() => {
        for (const { id, strip, view } of strips) {
          if (id === undefined || view <= 0) {
            continue;
          }
          const now = scrolls.get(id) ?? 0;
          const wanted = id === shown && span !== undefined ? scrollTo(now, span, view) : now;
          const next = filled(wanted, strip, view);
          if (next !== now) {
            scrolls.set(id, next);
          }
        }
      });
    }
  });

  // The engine unloads a page only while no view shows it. One out of view for
  // this long is let go: it runs on, and is drawn again when it is in view.
  // The desktop an older engine hands a shell has no such call.
  const unloads = "discard" in browser;
  const letGo = new SvelteSet<string>();
  const inView = (key: string) => {
    const box = boxes.get(key);
    const room = roomOf(screenOfKey(key));
    const x = (box?.x ?? 0) - scroll;
    return (
      box !== undefined &&
      !behind.has(key) &&
      x < room.x + room.width &&
      x + box.width > room.x &&
      box.y < room.y + room.height &&
      box.y + box.height > room.y
    );
  };
  const floatInView = (key: string) => {
    const id = workspaceOf(workspaces, key);
    return id !== undefined && shownOn.get(screenOf(workspaces, id) ?? "") === id;
  };
  const isDrawn = (page: Page, floating: boolean) => {
    const key = keyOf(page);
    if (page.isCaptured || (!overview && (inView(key) || (floating && floatInView(key))))) {
      return true;
    }
    // The overview shows every page that runs, and wakes none that does not.
    return page.isDiscarded !== true && (overview || !letGo.has(key));
  };
  const leaving = new Map<string, ReturnType<typeof setTimeout>>();
  $effect(() => {
    if (!unloads) {
      return;
    }
    const open = new Set<string>();
    for (const page of pages.current ?? []) {
      const key = keyOf(page);
      open.add(key);
      if (inView(key) || (isFloatKey(key) && floatInView(key))) {
        clearTimeout(leaving.get(key));
        leaving.delete(key);
        // After the focus that brought it into view, which looks here.
        void tick().then(() => letGo.delete(key));
      } else if (!leaving.has(key)) {
        leaving.set(
          key,
          setTimeout(() => letGo.add(key), letGoAfter),
        );
      }
    }
    for (const [key, timer] of leaving) {
      if (!open.has(key)) {
        clearTimeout(timer);
        leaving.delete(key);
        letGo.delete(key);
      }
    }
  });

  // The bar shows, and keys run, the extensions of the profile of the page last
  // focused. An Electron app's page is in none.
  const profile = $derived((pages.current ?? []).find((page) => keyOf(page) === active)?.profile);
  $effect(() => {
    if (profile !== undefined) {
      extensions.setProfile(profile);
    }
  });

  $effect(() => {
    const now = active;
    if (now !== undefined) {
      history = [now, ...history.filter((key) => key !== now)];
    }
  });

  /** The window of workspace `id` that held the keyboard last. */
  const lastIn = (id: number): string | undefined => {
    const here = workspaces.find((each) => each.id === id);
    const keys = here === undefined ? [] : windowsOf(here).filter((key) => exists(key) && !parked.includes(key));
    return history.find((key) => keys.includes(key)) ?? keys[0];
  };

  // The browser windows closed, last at the end, for Ctrl+Shift+T to open
  // again: a tab back in the stack it was in. Not a private page, nor an app.
  const MOST_CLOSED = 25;
  let closedPages: { url: string; profile: string | undefined; joins: string | undefined }[] = [];
  let knownPages = new Map<string, Page>();
  const remember = (key: string) => {
    const page = knownPages.get(key);
    if (page === undefined || page.isPrivate || page.isApp || !recordable(page.url)) {
      return;
    }
    const columns = placedBefore.find((each) => workspaceOf([each], key) !== undefined)?.columns ?? [];
    const joins = tabBeside(columns, key, "previous");
    closedPages = [...closedPages, { url: page.url, profile: page.profile, joins }].slice(-MOST_CLOSED);
  };

  /** Open the browser window closed last again, in the stack it was in. */
  export const reopenClosed = () => {
    const last = closedPages.at(-1);
    if (last === undefined) {
      return;
    }
    closedPages = closedPages.slice(0, -1);
    if (last.joins !== undefined && present.includes(last.joins)) {
      const asked = { key: last.joins, url: last.url };
      tabsAsked = [...tabsAsked, asked];
      setTimeout(() => {
        tabsAsked = tabsAsked.filter((each) => each !== asked);
      }, WAKE_LIMIT_MS);
    }
    browser.open(last.url, last.profile === undefined ? {} : { profile: last.profile });
  };

  // The active window closed: the keyboard goes to the window that takes its
  // place (successor), so it stays where it was and the view need not move;
  // else, as for a floating window, to the window of its workspace that held
  // it before.
  $effect(() => {
    const now = [
      ...apps.map((window) => window.appId),
      ...(pages.current ?? []).map(keyOf),
      ...asleep.map(({ key }) => key),
      ...starting.map(({ key }) => key),
      ...own.map(({ key }) => key),
    ];
    const shownPages = new Map((pages.current ?? []).map((page) => [keyOf(page), page] as const));
    untrack(() => {
      const closed = present.filter((key) => !now.includes(key));
      present = now;
      for (const key of closed) {
        fullscreen.delete(key);
        remember(key);
      }
      knownPages = shownPages;
      if (closed.length === 0) {
        return;
      }
      history = history.filter((key) => now.includes(key));
      if (active === undefined || !closed.includes(active)) {
        return;
      }
      const closedAt = placedBefore.find(({ id }) => id === shown)?.columns ?? [];
      const taking = successor(closedAt, active);
      const next = taking !== undefined && now.includes(taking) ? taking : lastIn(shown);
      if (next === undefined) {
        active = undefined;
        windows.focusShell();
      } else {
        // A page's frame is gone with it only after the next render.
        void tick().then(() => focus(next));
      }
    });
  });

  // Rearranges the strip around the active window; it keeps the keyboard.
  // A window the change resizes is drawn as a still of itself first (see the
  // settle below), so the change waits for its stills; changes queue behind
  // each other in order.
  let rearranging = Promise.resolve();
  const rearrangeAll = (change: (workspaces: Workspaces) => Workspaces, also?: () => void) => {
    rearranging = rearranging
      .then(async () => {
        const still = () => ({ x: 0, y: 0 });
        const before = placeAll(workspaces, sizesOf, rows, still);
        const after = placeAll(change(workspaces), sizesOf, rows, still);
        const resized = [...after].filter(([each, box]) => {
          const was = before.get(each);
          return was !== undefined && (was.width !== box.width || was.height !== box.height);
        });
        const taken = reducedMotion.current
          ? []
          : await Promise.all(resized.map(async ([each]) => [each, await stillOf(each)] as const));
        for (const [each, still] of taken) {
          if (still !== undefined) {
            stills.set(each, still);
          }
        }
        setWorkspaces(change(workspaces));
        // In the same update, so the tiles settle from where both left them.
        also?.();
      })
      .catch((error: unknown) => console.error("[windows] rearranging", error));
  };
  /** `change` on `key`'s strip. */
  const rearrange = (change: (columns: Columns, key: string) => Columns, key = active) => {
    if (key !== undefined) {
      rearrangeAll((now) => {
        const id = workspaceOf(now, key);
        return id === undefined ? now : mapColumns(now, id, (strip) => change(strip, key));
      });
    }
  };

  // While a page has the keyboard, keys never reach the shell's document, so
  // a native window cannot get them: the page must let go first.
  const releasePage = () => {
    const page = document.activeElement;
    if (page instanceof HTMLElement && page.closest(".browser") !== null) {
      page.blur();
    }
  };

  const exists = (key: string) =>
    apps.some((window) => window.appId === key) ||
    (pages.current ?? []).some((page) => keyOf(page) === key) ||
    asleep.some((each) => each.key === key) ||
    isStarting(key) ||
    isOwn(key);

  const focus = (key: string) => {
    // The overview has the keyboard, and hands it to the window it closes on.
    if (overview) {
      active = key;
      return;
    }
    // Drawn by the shell: it takes the keyboard when it sees it is active.
    if (asleep.some((each) => each.key === key) || isStarting(key) || isOwn(key)) {
      active = key;
      releasePage();
      windows.focusShell();
      return;
    }
    const page = (pages.current ?? []).find((each) => keyOf(each) === key);
    if (page === undefined) {
      releasePage();
      windows.focus(key);
      return;
    }
    // A page that closed before its frame mounted, as a popup can, has none.
    const frame = frames[key];
    if (frame !== undefined && frame !== null) {
      const drawn = isDrawn(page, isFloatKey(key));
      active = key;
      windows.focusShell();
      if (!drawn) {
        // Its page is drawn on the next render.
        void tick().then(() => frame.focus());
      } else {
        frame.focus();
      }
    }
  };

  // A page that opens takes the keyboard, as a native window does
  // (focusNewWindows). Pages open when the list first arrives were there
  // before this shell, as after `domicile load-shell`, and are left alone. So
  // is one an agent opened: focusing it hands the user's keyboard to it, which
  // takes it from the agent, and shows its workspace.
  $effect(() => {
    const current = pages.current;
    if (current === undefined) {
      return;
    }
    const keys = current.map(keyOf);
    const agents = new Set(current.filter((page) => page.agent !== undefined).map(keyOf));
    untrack(() => {
      const fresh = seen === undefined ? [] : keys.filter((key) => !seen?.has(key) && !quiet.delete(key));
      seen = new Set(keys);
      const last = fresh.filter((key) => !agents.has(key)).at(-1);
      if (last !== undefined) {
        // Its frame mounts on the next render.
        void tick().then(() => focus(last));
      }
    });
  });

  /** Give the keyboard back to the window that last held it, or to the overview. */
  export const refocus = () => {
    if (overview) {
      windows.focusShell();
      layer?.focus();
    } else if (active !== undefined && exists(active)) {
      focus(active);
    }
  };

  /** Focus the neighbor of the active window in `direction`; past the strip's end, the screen beside. */
  export const move = (direction: Direction) => {
    const next = neighbor(columns, active, direction);
    if (next !== undefined) {
      focus(next);
      void warp();
    } else if (
      (direction === "left" || direction === "right") &&
      edge(columns, active, direction === "left" ? "first" : "last") === active
    ) {
      focusScreen(direction);
    }
  };

  /** The screen left or right of the one with the keyboard, by where their rooms are. */
  const screenBeside = (side: "left" | "right"): string | undefined => {
    const order = [...screens].sort((one, other) => one.room.x - other.room.x).map(({ name }) => name);
    const at = order.indexOf(here);
    return order[side === "left" ? at - 1 : at + 1];
  };
  const screenFor = (target: string): string | undefined =>
    target === "left" || target === "right" ? screenBeside(target) : names.includes(target) ? target : undefined;

  /** Give the keyboard to the screen left or right, or by name: its shown workspace's window that held it last. */
  export const focusScreen = (target: string) => {
    const screen = screenFor(target);
    const id = screen === undefined ? undefined : (shownOn.get(screen) ?? firstOn(screen));
    if (id !== undefined) {
      showWorkspace(id);
    }
  };

  /** Move the active window's column to the screen left or right, or by name, onto the workspace it shows. */
  export const moveToScreen = (target: string) => {
    const key = active;
    const screen = screenFor(target);
    const id = screen === undefined ? undefined : (shownOn.get(screen) ?? firstOn(screen));
    if (key === undefined || id === undefined || id === workspaceOf(workspaces, key)) {
      return;
    }
    const after = lastIn(id);
    rearrangeAll(
      (now) => movedTo(now, key, id, "column", after),
      () => {
        if (active === key) {
          setWorkspaces(workspaces, id);
          focus(key);
        }
      },
    );
  };

  /** The screen the window with the keyboard is on, by name. */
  export const focusedScreen = (): string => here;

  /** The screen a fullscreen window fills, if one does. */
  export const coveredScreen = (): string | undefined => (covering === undefined ? undefined : screenOfKey(covering));

  /** Every workspace of `screen` from the top, and whether it is the one it shows. */
  export const listWorkspaces = (screen = here): { id: number; shown: boolean; empty: boolean }[] =>
    workspaces
      .filter((each) => each.screen === screen)
      .map((each) => ({ id: each.id, shown: each.id === shownOn.get(screen), empty: isEmpty(each) }));

  // On `screen`. A number past the last is the last.
  const idOf = (target: WorkspaceTarget, screen = here): number | undefined => {
    const own = workspaces.filter((each) => each.screen === screen);
    const at = own.findIndex(({ id }) => id === shownOn.get(screen));
    const last = own.length - 1;
    switch (target) {
      case "up":
        return own[Math.max(0, at - 1)]?.id;
      case "down":
        return own[Math.min(last, at + 1)]?.id;
      case "previous":
        return shownBefore;
      default:
        return own[Math.max(0, Math.min(last, target - 1))]?.id;
    }
  };

  const showWorkspace = (id: number) => {
    if (id === shown) {
      return;
    }
    const key = lastIn(id);
    setWorkspaces(workspaces, id);
    active = key;
    if (key === undefined) {
      releasePage();
      windows.focusShell();
      refocus();
    } else {
      focus(key);
      void warp();
    }
  };

  /** Show a workspace of `screen`, and focus its window that held the keyboard last. */
  export const focusWorkspace = (target: WorkspaceTarget, screen = here) => {
    const id = idOf(target, screen);
    if (id !== undefined) {
      showWorkspace(id);
    }
  };

  /**
   * Make workspace `target` agent seat `agent`'s own: the windows it opens
   * from now on open there. Shows nothing; the user stays where they are.
   */
  export const chooseAgentWorkspace = (agent: string, target: number) => {
    const id = idOf(target, names[0]);
    if (id !== undefined) {
      agentWorkspaces.set(agent, id);
    }
  };

  const takeTo = (target: WorkspaceTarget, what: "column" | "window") => {
    const key = active;
    if (key === undefined || workspaceOf(workspaces, key) !== shown) {
      return;
    }
    // Up from the first workspace makes a new first one, as for a main app
    // that wants a workspace of its own.
    const onTop = target === "up" && firstOn(here) === shown;
    const id = onTop ? undefined : idOf(target);
    if (!onTop && (id === undefined || id === shown)) {
      return;
    }
    const after = id === undefined ? undefined : lastIn(id);
    rearrangeAll(
      (now) => (id === undefined ? movedToNewFirst(now, key, what) : movedTo(now, key, id, what, after)),
      () => {
        const to = workspaceOf(workspaces, key);
        if (active === key && to !== undefined && to !== shown) {
          setWorkspaces(workspaces, to);
        }
      },
    );
  };

  /**
   * Move the active window's column to a workspace, and show it there. Up
   * from the first, it gets a new first workspace of its own.
   */
  export const moveToWorkspace = (target: WorkspaceTarget) => takeTo(target, "column");

  /** Move the active window up or down in its column, or from its end to the next workspace. */
  export const moveWindowOrToWorkspace = (direction: "up" | "down") => {
    if (neighbor(columns, active, direction) === undefined || columnOf(columns, active) === -1) {
      takeTo(direction, "window");
    } else {
      moveWindow(direction);
    }
  };

  const closeKey = (key: string) => {
    const page = (pages.current ?? []).find((each) => keyOf(each) === key);
    if (page !== undefined) {
      browser.close(page.id);
    } else if (asleep.some((each) => each.key === key)) {
      doze(key);
    } else if (isStarting(key)) {
      stopWaiting(key);
    } else if (isOwn(key)) {
      own = own.filter((each) => each.key !== key);
    } else if (exists(key)) {
      windows.close(key);
    }
  };

  /** Ask the active window to close. */
  export const close = () => {
    if (active !== undefined) {
      closeKey(active);
    }
  };

  /** Focus the first or last column, in the active window's row. */
  export const moveToEdge = (end: "first" | "last") => {
    const next = edge(columns, active, end);
    if (next !== undefined) {
      focus(next);
      void warp();
    }
  };

  /** niri's consume-or-expel-window-left and -right on the active window. */
  export const consumeOrExpel = (side: "left" | "right") =>
    rearrange((now, key) => consumedOrExpelled(now, key, side, width));

  /** The next column's top window joins the active window's column. */
  export const consume = () => rearrange(consumed);

  /** The active window leaves its column for a column of its own on the right. */
  export const expel = () => rearrange((now, key) => expelled(now, key, width));

  /** Move the active window's column one place, or to an end of the strip. */
  export const moveColumn = (to: "left" | "right" | "first" | "last") =>
    rearrange((now, key) => columnMoved(now, key, to));

  /** Move the active window up or down in its column. */
  export const moveWindow = (direction: "up" | "down") => rearrange((now, key) => windowMoved(now, key, direction));

  /**
   * The mirror of `consumeOrExpel` for stacks: the active window joins the
   * stack beside it, or leaves its own for a column on that side.
   */
  export const stackOrUnstack = (side: "left" | "right") =>
    rearrange((now, key) => stackedOrUnstacked(now, key, side, width));

  /** The next column's top window joins the active window's stack. */
  export const pullIntoStack = () => rearrange(pulledIn);

  /** The active window leaves its stack for a cell of its own under it. */
  export const unstack = () => rearrange(unstacked);

  const focusIn = (next: string | undefined) => {
    if (next !== undefined) {
      focus(next);
      void warp();
    }
  };

  /** Focus the tab before or after the active window in its stack. */
  export const focusTab = (side: "previous" | "next") =>
    focusIn(active === undefined ? undefined : tabBeside(columns, active, side));

  /** Focus the `n`th tab, from 1, of the active window's stack; past the last, the last. */
  export const focusNthTab = (n: number) => focusIn(active === undefined ? undefined : nthTab(columns, active, n));

  // Windows a new tab was asked for, oldest first, until its blank page opens.
  let tabsAsked: { key: string; url: string }[] = [];
  const blankPage = (url: string) => url === "" || url === "about:blank";

  /** Open a blank page as a tab of `key`'s stack, right after it, in its profile. */
  export const newTab = (key = active) => {
    if (key === undefined) {
      return;
    }
    const profile = (pages.current ?? []).find((page) => keyOf(page) === key)?.profile;
    const asked = { key, url: "about:blank" };
    tabsAsked = [...tabsAsked, asked];
    browser.open(asked.url, profile === undefined ? {} : { profile });
    // One that never opens must not take a blank page opened later.
    setTimeout(() => {
      tabsAsked = tabsAsked.filter((each) => each !== asked);
    }, WAKE_LIMIT_MS);
  };

  /** Move the active window one place in its stack. */
  export const moveTab = (side: "previous" | "next") => rearrange((now, key) => tabMoved(now, key, side));

  /** Maximize the active window's column, or give it back its width. */
  export const maximize = () => rearrange(toggleFull);

  const setFullscreen = (key: string, on: boolean) => {
    if (on) {
      fullscreen.add(key);
    } else {
      fullscreen.delete(key);
    }
  };

  /** Fill the screen with the active window, or put it back on the strip. */
  export const toggleFullscreen = () => {
    if (active !== undefined && exists(active)) {
      setFullscreen(active, !fullscreen.has(active));
    }
  };

  /** Step the active window's column through `presets`. */
  export const cycleWidth = () => rearrange((now, key) => nextPreset(now, key, presets));

  /** Scroll the active window's column to the middle of the view. */
  export const center = () => {
    const span = across[columnOf(columns, active)];
    if (span !== undefined) {
      scrolls.set(shown, centered(span, viewWidth));
    }
  };

  /** Take the active window off the strip, and focus its neighbor. */
  export const park = () => {
    const key = active;
    if (key === undefined || !exists(key)) {
      return;
    }
    const next =
      tabBeside(columns, key, "next") ??
      (["left", "right", "up", "down"] as const)
        .map((direction) => neighbor(columns, key, direction))
        .find((found) => found !== undefined && found !== key);
    const box = boxes.get(key);
    if (box !== undefined) {
      parkedSizes[key] = { width: box.width, height: box.height };
    }
    parked = [...parked.filter((each) => each !== key), key];
    if (next === undefined) {
      active = undefined;
      releasePage();
      windows.focusShell();
    } else {
      focus(next);
    }
  };

  const minimize = (key: string) => {
    if (key === active) {
      park();
    } else if (!parked.includes(key)) {
      parked = [...parked, key];
    }
  };

  // What native windows ask to be. None of it happens until the states say so.
  $effect(() =>
    fromListening(
      () => windows.requests(),
      "what windows ask",
    )((request) => {
      const { appId } = request;
      switch (request.kind) {
        case WindowRequestKind.Fullscreen:
        case WindowRequestKind.Unfullscreen:
          return setFullscreen(appId, request.kind === WindowRequestKind.Fullscreen);
        case WindowRequestKind.Maximize:
        case WindowRequestKind.Unmaximize:
          return rearrange((now) => setFull(now, appId, request.kind === WindowRequestKind.Maximize), appId);
        case WindowRequestKind.Minimize:
          return minimize(appId);
        default:
          return undefined;
      }
    }),
  );

  const isMaximized = (key: string) =>
    workspaces.some((each) => each.columns[columnOf(each.columns, key)]?.full === true);

  const TILED = [WindowState.TiledLeft, WindowState.TiledRight, WindowState.TiledTop, WindowState.TiledBottom];
  const told = new Map<string, string>();
  $effect(() => {
    for (const { appId } of apps) {
      const states = [
        ...TILED,
        ...(isMaximized(appId) ? [WindowState.Maximized] : []),
        ...(fullscreen.has(appId) ? [WindowState.Fullscreen] : []),
      ];
      const said = states.join();
      if (told.get(appId) !== said) {
        told.set(appId, said);
        windows
          .setStates(appId, states)
          .then((set) =>
            set.match({ Ok: () => undefined, Err: (error) => console.error("[windows] states of", appId, error) }),
          )
          .catch((error: unknown) => console.error("[windows] states of", appId, error));
      }
    }
    for (const appId of told.keys()) {
      if (!apps.some((window) => window.appId === appId)) {
        told.delete(appId);
      }
    }
  });

  // What an Electron app asks its window to be, acted on as it changes.
  type Wants = { fullscreen: boolean; maximized: boolean; minimized: boolean };
  const wishes = new Map<string, Wants>();
  $effect(() => {
    for (const page of pages.current ?? []) {
      const key = keyOf(page);
      const was = wishes.get(key) ?? { fullscreen: false, maximized: false, minimized: false };
      const now = { fullscreen: page.wantsFullscreen, maximized: page.wantsMaximized, minimized: page.wantsMinimized };
      wishes.set(key, now);
      untrack(() => {
        if (now.fullscreen !== was.fullscreen) {
          setFullscreen(key, now.fullscreen);
        }
        if (now.maximized !== was.maximized) {
          rearrange((each) => setFull(each, key, now.maximized), key);
        }
        if (now.minimized && !was.minimized) {
          minimize(key);
        } else if (was.minimized && !now.minimized && parked.includes(key)) {
          void show(key);
        }
      });
    }
  });
  $effect(() => {
    for (const page of pages.current ?? []) {
      const key = keyOf(page);
      browser.setWindowState(page.id, {
        fullscreen: fullscreen.has(key),
        maximized: isMaximized(key),
        minimized: parked.includes(key),
      });
    }
  });

  // Longer than the engine takes to hear that no view shows a page.
  const HIDDEN_MS = 1000;

  /** Park the active window, and free its page's memory until it is shown. */
  export const unload = () => {
    const page = (pages.current ?? []).find((each) => keyOf(each) === active);
    if (page === undefined || !unloads) {
      return;
    }
    const key = keyOf(page);
    park();
    letGo.add(key);
    setTimeout(() => {
      if (parked.includes(key)) {
        browser.discard(page.id);
      }
    }, HIDDEN_MS);
  };

  const bring = async (key: string) => {
    overview = false;
    if (parked.includes(key)) {
      parked = parked.filter((each) => each !== key);
      // Placed beside the active window once the columns follow.
      await tick();
    }
    focus(key);
  };

  /** Bring `key` back, parked or not, and give it the keyboard. */
  export const show = async (key: string) => {
    await bring(key);
    await warp();
  };

  /** Every open window, the strip's first and then the parked. */
  export const listing = (): Listed[] => {
    const native = apps.map((window) => ({
      key: window.appId,
      title: window.title,
      app: window.desktopId,
      private: false,
    }));
    const browsers = (pages.current ?? []).map((page) => ({
      key: keyOf(page),
      title: page.title || page.url,
      // An app window's id is its desktop entry's, as croshome writes them.
      app: page.isApp && page.appId !== "" ? page.appId : "browser",
      private: page.isPrivate,
    }));
    // The session keeps no private page, so none sleeps.
    const sleeping = asleep.map(({ key, title, url, isApp, appId }) => ({
      key,
      title: title || url,
      app: isApp && appId !== "" ? appId : "browser",
      private: false,
    }));
    const drawn = own.map(({ key, kind, title }) => ({ key, title, app: kind, private: false }));
    const order = workspaces.flatMap(windowsOf);
    return [...native, ...browsers, ...sleeping, ...drawn]
      .map((window) => ({ ...window, parked: parked.includes(window.key) }))
      .sort((a, b) => Number(a.parked) - Number(b.parked) || order.indexOf(a.key) - order.indexOf(b.key));
  };

  // Tiles settle as manganese's windows do (useSettling in domicile): a tile
  // takes its new box at once, so its client is asked for the new size at
  // once, and the engine holds the page's frame until the client draws at it.
  // The tile is then drawn where it was, with `transform`, and eased into the
  // new box. Only the transform animates, never the layout, so the client is
  // configured once per change.
  //
  // Where it was is where it was drawn, read before the DOM updates: mid-way
  // through a settle when a new one interrupts it, so nothing jumps.
  //
  // A resized window crossfades as niri's do: a still of it at its old size
  // covers it, scaled with the tile, and fades out as the tile settles. The
  // scale stretches the client's new drawing up to twice over; under the
  // still, it shows only as the scale nears 1.
  const reducedMotion = new MediaQuery("prefers-reduced-motion: reduce");
  const SETTLE_CURVE = "cubic-bezier(0.2, 0, 0, 1)";
  // A still slower than this is not worth holding the change for.
  const STILL_WAIT_MS = 150;
  const tiles: Record<string, HTMLElement | null> = {};
  const stillImages: Record<string, HTMLImageElement | null> = {};
  const stills = new SvelteMap<string, string>();
  let drawnBefore = new Map<string, DOMRect>();
  let measured = $state(0);

  // Decoded before it is shown, so its first frame has it.
  const stillOf = async (key: string): Promise<string | undefined> => {
    if (asleep.some((each) => each.key === key) || isStarting(key) || isOwn(key)) {
      return undefined;
    }
    const page = (pages.current ?? []).find((each) => keyOf(each) === key);
    const taking = capture
      .preview(page === undefined ? PreviewedWindow.App(key) : PreviewedWindow.Browser(page.id))
      .then((taken) =>
        taken.match({
          Ok: async (still) => {
            const image = new Image();
            image.src = still;
            await image.decode();
            return still;
          },
          Err: (error) => {
            console.error("[windows] no still of", key, error);
            return undefined;
          },
        }),
      );
    const late = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), STILL_WAIT_MS));
    return Promise.race([taking, late]);
  };

  const fadeStill = (key: string) => {
    const still = stills.get(key);
    const image = stillImages[key];
    if (still === undefined || image === undefined || image === null || image.getAnimations().length > 0) {
      return;
    }
    const fading = image.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: settle,
      easing: SETTLE_CURVE,
      fill: "forwards",
    });
    fading.onfinish = () => {
      if (stills.get(key) === still) {
        stills.delete(key);
      }
    };
  };

  // How far a Meta drag moved each floating window from the middle of the view.
  const floatMoves = new SvelteMap<string, { x: number; y: number }>();
  // What of a floating window stays in the view, however far it is dragged.
  const FLOAT_SHOWS = 48;

  // A float's size once it was toggled or resized; else the one its window asks.
  const floatSizes = new SvelteMap<string, Size>();
  // The room of `key`'s screen.
  const roomFor = (key: string): Size => {
    const { width, height } = roomOf(screenOfKey(key));
    return { width, height };
  };
  const floatSizeOf = (key: string): Size => {
    const set = floatSizes.get(key);
    if (set !== undefined) {
      return set;
    }
    const page = (pages.current ?? []).find((each) => keyOf(each) === key);
    const window = apps.find((each) => each.appId === key);
    const wanted =
      page !== undefined
        ? page
        : window === undefined
          ? undefined
          : {
              width: window.width ?? window.minWidth ?? undefined,
              height: window.height ?? window.minHeight ?? undefined,
            };
    return floatSize(wanted, roomFor(key));
  };

  // Where a floating window is `moved` from the middle, kept in the view.
  // In page pixels, in its screen's room.
  const floatPlace = (key: string, moved: { x: number; y: number }) => {
    const { width: w, height: h } = floatSizeOf(key);
    const id = workspaceOf(workspaces, key) ?? shown;
    const room = roomOf(screenOf(workspaces, id));
    const y = rows.get(id)?.y ?? 0;
    const within = (offset: number, size: number, room: number) => {
      const middle = (room - size) / 2;
      return Math.min(Math.max(middle + offset, FLOAT_SHOWS - size), room - FLOAT_SHOWS) - middle;
    };
    const kept = { x: within(moved.x, w, room.width), y: within(moved.y, h, room.height) };
    return {
      box: {
        x: room.x + (room.width - w) / 2 + kept.x,
        y: room.y + y + (room.height - h) / 2 + kept.y,
        width: w,
        height: h,
      },
      kept,
    };
  };

  const floatBox = (key: string) => floatPlace(key, floatMoves.get(key) ?? { x: 0, y: 0 }).box;

  const isFloating = (key: string) => !parked.includes(key) && isFloatKey(key);

  /** Float the active window at its tile's size, or tile it again. */
  export const toggleFloating = () => {
    const key = active;
    if (key === undefined || parked.includes(key) || overview) {
      return;
    }
    const floating = isFloatKey(key);
    if (!floating) {
      const box = boxes.get(key);
      floatSizes.set(
        key,
        floatSize(box === undefined ? undefined : { width: box.width, height: box.height }, roomFor(key)),
      );
      floatMoves.delete(key);
    }
    floatChoice.set(key, !floating);
    void tick().then(() => focus(key));
  };

  // Closed windows' float state goes with them.
  $effect(() => {
    const open = new Set([...(pages.current ?? []).map(keyOf), ...apps.map((window) => window.appId)]);
    for (const map of [floatChoice, openedFloating, floatSizes, floatMoves]) {
      for (const key of [...map.keys()]) {
        if (!open.has(key)) {
          map.delete(key);
        }
      }
    }
  });

  let strip = $state<HTMLElement>();
  // Where the last workspace of the screen with the keyboard ends, down from its room's top.
  const bottom = $derived(Math.max(viewHeight, ...[...rowsHere.values()].map((row) => row.y + row.height)));
  const parkedBoxes = $derived.by(() => {
    if (!overview) {
      return new Map<string, Box>();
    }
    const parkedAt = parked.flatMap((key): [string, Size][] => {
      const page = (pages.current ?? []).find((each) => keyOf(each) === key);
      if (page === undefined && !exists(key)) {
        return [];
      }
      const fallback = isFloatKey(key) ? floatBox(key) : undefined;
      return [[key, parkedSizes[key] ?? fallback ?? { width: (viewWidth - gap) * width, height: viewHeight }]];
    });
    const own = workspaces.filter((each) => each.screen === here);
    const row = parkedRow(new Map(parkedAt), { strip: widest(own, sizes), height: bottom, gap });
    return new Map([...row].map(([key, box]) => [key, { ...box, x: box.x + area.x, y: box.y + area.y }]));
  });

  // Before the DOM takes the new boxes. Parked windows too: the first run is
  // at once, so all it reads is declared above.
  $effect.pre(() => {
    void boxes;
    void scroll;
    void parkedBoxes;
    void covering;
    untrack(() => {
      drawnBefore = new Map();
      for (const [key, tile] of Object.entries(tiles)) {
        if (tile !== null) {
          drawnBefore.set(key, tile.getBoundingClientRect());
        }
      }
      measured += 1;
    });
  });

  // Once per measurement, not on what the measurement reads: an effect before
  // this one in the same flush writes `columns`, and this would then run before
  // they are measured, and ease from where the last move began.
  $effect(() => {
    void measured;
    untrack(() => {
      if (reducedMotion.current) {
        return;
      }
      // Rects are on the screen; a tile moves in the strip's own pixels, which
      // the overview draws smaller.
      const drawn = strip === undefined || viewWidth === 0 ? 1 : strip.getBoundingClientRect().width / viewWidth;
      for (const [key, tile] of Object.entries(tiles)) {
        const before = drawnBefore.get(key);
        if (tile === null || before === undefined || before.width === 0 || before.height === 0) {
          stills.delete(key);
          continue;
        }
        fadeStill(key);
        for (const running of tile.getAnimations()) {
          running.cancel();
        }
        const after = tile.getBoundingClientRect();
        if (after.width === 0 || after.height === 0) {
          continue;
        }
        const x = (before.left - after.left) / drawn;
        const y = (before.top - after.top) / drawn;
        const scaleX = before.width / after.width;
        const scaleY = before.height / after.height;
        if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(scaleX - 1) < 0.001 && Math.abs(scaleY - 1) < 0.001) {
          continue;
        }
        tile.animate([{ transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` }, { transform: "none" }], {
          duration: settle,
          easing: SETTLE_CURVE,
        });
      }
    });
  });

  // Where a window is once it settles, in the page.
  let viewElement = $state<HTMLElement>();
  const boxOf = (key: string): Box | undefined => {
    if (key === covering) {
      return placeOf(screenOfKey(key)).box;
    }
    const corner = viewElement?.getBoundingClientRect();
    const floating = isFloating(key);
    const box = floating ? floatBox(key) : boxes.get(key);
    return corner === undefined || box === undefined
      ? undefined
      : { ...box, x: corner.x + box.x - (floating ? 0 : scroll), y: corner.y + box.y };
  };

  $effect(() => followPointerLock(windows));

  // Held once the engine holds it, and let go when the window that asked loses
  // the keyboard.
  const confined = $derived(confineFor(list.current, focused.current));
  const confinedKey = $derived(confined?.appId);
  const confinement = $derived.by(() => {
    const box = confined === undefined || overview ? undefined : boxOf(confined.appId);
    return confined === undefined || box === undefined ? "[]" : JSON.stringify(confinedTo(confined, box));
  });
  const isConfined = $derived(confinement !== "[]");
  $effect(() => {
    const key = confinedKey;
    if (key === undefined || !isConfined) {
      return undefined;
    }
    let held = true;
    let said = false;
    const stop = $effect.root(() => {
      $effect(() => {
        pointer
          .confine(JSON.parse(confinement) as Box[])
          .then(() => {
            if (held && !said) {
              said = true;
              windows.pointerConstrained(key, true);
            }
          })
          .catch((error: unknown) => console.error("[windows] confining the pointer", error));
      });
    });
    return () => {
      held = false;
      stop();
      pointer.confine([]).catch((error: unknown) => console.error("[windows] letting the pointer go", error));
      if (said) {
        windows.pointerConstrained(key, false);
      }
    };
  });

  // To the middle of the window, when the pointer is over another window and
  // would take focus back. A pointer over the bar stays where it is.
  const warp = async () => {
    if (!warps) {
      return;
    }
    await tick();
    const to = active;
    const box = to === undefined || overview ? undefined : boxOf(to);
    if (box === undefined) {
      return;
    }
    const others = (pages.current ?? []).flatMap((page) => {
      const key = keyOf(page);
      const other = key === to ? undefined : boxOf(key);
      return other === undefined ? [] : [other];
    });
    if (others.length > 0) {
      pointer.warp(box.x + box.width / 2, box.y + box.height / 2, others, box);
    }
  };

  // A page's context menu. Drawn out of its tile, whose transform and clip
  // would place it.
  let menu = $state.raw<{ entries: Entry[]; x: number; y: number; onclose?: (() => void) | undefined }>();
  const closeMenu = (which: typeof menu) => {
    if (menu === which) {
      menu = undefined;
      refocus();
    }
    which?.onclose?.();
  };
  const openMenu = (entries: Entry[], x: number, y: number, onclose?: () => void) => {
    const replaced = menu;
    const next = { entries, x, y, onclose };
    menu = next;
    replaced?.onclose?.();
    return () => closeMenu(next);
  };

  // What pages ask for files, one shown at a time, oldest first.
  let choosing = $state.raw<readonly DomicileFileChooserEvent[]>([]);
  const answerFiles = (request: DomicileFileChooserEvent) => (answer: PortalAnswer) => {
    choosing = choosing.filter((each) => each !== request);
    try {
      if (answer.kind === PortalAnswerKind.FileChooser) {
        request.choose(answer.chosen.paths);
      } else {
        request.cancel();
      }
    } catch (error) {
      // Its page went meanwhile, or it takes no such paths.
      console.error("[windows] files", error);
    }
    if (choosing.length === 0) {
      refocus();
    }
  };

  // The overview: the strip's box, drawn smaller by a transform. The windows
  // keep their layout, so no client draws anew, and stay live. A layer over
  // them takes the pointer and the keyboard.
  let layer = $state<HTMLElement | null>();
  const view = $derived({ width: viewWidth, height: viewHeight });
  // Of the screen with the keyboard; the overview shows only its workspaces.
  // Measured from its room's corner, which boundsOf always takes in.
  const bounds = $derived.by(() => {
    const local = boundsOf(
      [
        ...[...rowsHere.values()].map((row) => ({ x: area.x, width: 0, height: row.height, y: area.y + row.y })),
        ...[...boxes].filter(([key]) => screenOfKey(key) === here).map(([, box]) => box),
        ...parkedBoxes.values(),
      ].map((box) => ({ ...box, x: box.x - area.x, y: box.y - area.y })),
    );
    return { ...local, x: local.x + area.x, y: local.y + area.y };
  });
  const zoom = $derived(zoomFor(bounds, view));
  let wanted = $state(0);
  const pan = $derived(clampPan(wanted, bounds, view, zoom));
  let wantedDown = $state(0);
  const panDown = $derived(clampPan(wantedDown, turned(bounds), turned(view), zoom));
  // Down from the room's top.
  const top = $derived(viewHeight / 2 - zoom * panDown);
  const camera = $derived(
    overview
      ? `translate(${area.x + viewWidth / 2 - zoom * (pan - scroll)}px, ${area.y + top}px) scale(${zoom})`
      : "none",
  );
  // In the overview, a window of another screen is not drawn.
  const offView = (key: string) => overview && !parked.includes(key) && screenOfKey(key) !== here;

  // The active window in the overview's view.
  $effect.pre(() => {
    const box = active === undefined ? undefined : (boxes.get(active) ?? parkedBoxes.get(active));
    if (overview && box !== undefined) {
      untrack(() => {
        wanted = panTo(pan, box, view, zoom);
        wantedDown = panTo(panDown, turned(box), turned(view), zoom);
      });
    }
  });

  $effect(() => {
    if (layer !== undefined && layer !== null) {
      untrack(refocus);
    }
  });

  /** Open the overview, or close it on the active window. */
  export const toggleOverview = () => {
    if (overview) {
      overview = false;
      refocus();
    } else {
      wanted = area.x + scroll + viewWidth / 2;
      wantedDown = area.y + viewHeight / 2;
      releasePage();
      overview = true;
    }
  };

  /** Open or close the overview. */
  export const setOverview = (open: boolean) => {
    if (open !== overview) {
      toggleOverview();
    }
  };

  let drag = $state<{ key: string; from: { x: number; y: number }; by: { x: number; y: number } }>();
  // Into a workspace, by its id, when it is empty.
  let dropping = $state<Drop | "park" | number>();
  let pressed: { key: string | undefined; from: { x: number; y: number } } | undefined;
  // A Meta+right-drag resizing a float from its bottom right corner.
  let sizing: { key: string; from: { x: number; y: number }; size: Size; moved: { x: number; y: number } } | undefined;
  const DRAG_AFTER = 8;

  // Where a point on screen is in the boxes' coordinates.
  const pointIn = ({ clientX, clientY }: MouseEvent) => {
    if (!overview) {
      const corner = viewElement?.getBoundingClientRect();
      return { x: clientX - (corner?.left ?? 0) + scroll, y: clientY - (corner?.top ?? 0) };
    }
    const corner = layer?.getBoundingClientRect();
    return {
      x: (clientX - (corner?.left ?? 0) - viewWidth / 2) / zoom + pan,
      y: (clientY - (corner?.top ?? 0) - top) / zoom,
    };
  };

  // Floating windows are over the others.
  const keyAt = ({ clientX: x, clientY: y }: MouseEvent) =>
    Object.entries(tiles)
      .filter(([, tile]) => {
        const rect = tile?.getBoundingClientRect();
        return rect !== undefined && x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
      })
      .map(([key]) => key)
      .sort((one, other) => Number(boxes.has(one)) - Number(boxes.has(other)))[0];

  const press = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.button === 0) {
      event.currentTarget.setPointerCapture(event.pointerId);
      pressed = { key: keyAt(event), from: pointIn(event) };
    }
  };

  const dragOver = (event: PointerEvent) => {
    if (sizing !== undefined) {
      const at = pointIn(event);
      const size = resized(sizing.size, { x: at.x - sizing.from.x, y: at.y - sizing.from.y }, roomFor(sizing.key));
      floatSizes.set(sizing.key, size);
      // Its top left stays: the box is placed from the middle.
      floatMoves.set(sizing.key, {
        x: sizing.moved.x + (size.width - sizing.size.width) / 2,
        y: sizing.moved.y + (size.height - sizing.size.height) / 2,
      });
      return;
    }
    const key = pressed?.key;
    if (pressed === undefined || key === undefined) {
      return;
    }
    const at = pointIn(event);
    const by = { x: at.x - pressed.from.x, y: at.y - pressed.from.y };
    const far = drag !== undefined || Math.hypot(by.x, by.y) * (overview ? zoom : 1) >= DRAG_AFTER;
    if (!overview && isFloating(key)) {
      // Free, with nowhere to drop: it stays where it is let go.
      if (far) {
        drag = { key, from: pressed.from, by };
      }
      return;
    }
    if (!(boxes.has(key) || parkedBoxes.has(key))) {
      return;
    }
    if (far) {
      drag = { key, from: pressed.from, by };
      const onto = overview ? here : screenAt(at.x - scroll, at.y);
      const ownRows = new Map([...rows].filter(([id]) => screenOf(workspaces, id) === onto));
      const into = workspaces.find(({ id }) => id === rowAt(ownRows, at.y - roomOf(onto).y));
      dropping =
        overview && at.y - area.y > bottom + ROW_GAP / 2
          ? "park"
          : into?.columns.length === 0
            ? into.id
            : dropAt(into?.columns ?? [], boxes, key, at);
    }
  };

  // The screen whose room holds a point on the page, else the one with the keyboard.
  const screenAt = (x: number, y: number): string =>
    screens.find(({ room }) => x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height)
      ?.name ?? here;

  const unpark = async (key: string) => {
    parked = parked.filter((each) => each !== key);
    // Beside the active window once the columns follow.
    await tick();
  };

  const drop = async (key: string, where: Drop | "park" | number | undefined) => {
    const letGo = () => {
      drag = undefined;
      dropping = undefined;
    };
    if (where === undefined || (where === "park" && parked.includes(key))) {
      letGo();
    } else if (where === "park") {
      active = key;
      park();
      letGo();
    } else {
      if (parked.includes(key)) {
        await unpark(key);
      }
      active = key;
      // A floating window goes back to its own place.
      if (!workspaces.some((each) => columnOf(each.columns, key) !== -1)) {
        letGo();
      } else {
        rearrangeAll(
          (now) => droppedIn(now, key, where, width),
          () => {
            setWorkspaces(workspaces, workspaceOf(workspaces, key));
            letGo();
          },
        );
      }
    }
  };

  const release = (event: PointerEvent) => {
    const { key } = pressed ?? {};
    pressed = undefined;
    if (drag !== undefined) {
      void drop(drag.key, dropping);
    } else if (key === undefined) {
      const y = pointIn(event).y - area.y;
      const id = rowAt(rowsHere, y);
      if (id !== undefined && y < bottom) {
        showWorkspace(id);
      }
      toggleOverview();
    } else {
      void bring(key);
    }
  };

  // Meta and the left button drag a window outside the overview too, and drop
  // it as the overview does. While Meta is held, no window takes the pointer
  // (`grabbing` in the style), so the press reaches the shell over a browser
  // window too, whose page would otherwise get it. The page sees every key,
  // whichever window has the keyboard; a browser page's come as guest events.
  // A move without Meta sets it right after a release the page did not see.
  let metaHeld = $state(false);
  $effect(() => {
    const follow = (event: Event) => {
      if (event instanceof KeyboardEvent || event instanceof PointerEvent) {
        metaHeld = event.metaKey;
      }
    };
    const letGo = () => (metaHeld = false);
    const kinds = ["keydown", "keyup", WEBVIEW_GUEST_KEYDOWN_EVENT, WEBVIEW_GUEST_KEYUP_EVENT, "pointermove"];
    for (const kind of kinds) {
      document.addEventListener(kind, follow, true);
    }
    window.addEventListener("blur", letGo);
    return () => {
      for (const kind of kinds) {
        document.removeEventListener(kind, follow, true);
      }
      window.removeEventListener("blur", letGo);
    };
  });

  const metaPress = (event: PointerEvent) => {
    if (!overview && event.button === 2 && event.metaKey && viewElement !== undefined) {
      const key = keyAt(event);
      if (key !== undefined && isFloating(key)) {
        event.preventDefault();
        event.stopPropagation();
        viewElement.setPointerCapture(event.pointerId);
        sizing = { key, from: pointIn(event), size: floatSizeOf(key), moved: floatMoves.get(key) ?? { x: 0, y: 0 } };
        return;
      }
    }
    const key = overview || event.button !== 0 || !event.metaKey ? undefined : keyAt(event);
    if (key !== undefined && viewElement !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      viewElement.setPointerCapture(event.pointerId);
      pressed = { key, from: pointIn(event) };
    }
  };

  const metaRelease = () => {
    const { key } = pressed ?? {};
    pressed = undefined;
    if (drag !== undefined && isFloating(drag.key)) {
      const was = floatMoves.get(drag.key) ?? { x: 0, y: 0 };
      floatMoves.set(drag.key, floatPlace(drag.key, { x: was.x + drag.by.x, y: was.y + drag.by.y }).kept);
      active = drag.key;
      drag = undefined;
    } else if (drag !== undefined) {
      void drop(drag.key, dropping);
    } else if (key !== undefined) {
      focus(key);
    }
  };

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    // Up and down only where it reaches further than the view.
    const tall = bounds.height * zoom > viewHeight;
    wanted = clampPan(pan + (event.deltaX || (tall ? 0 : event.deltaY)) / zoom, bounds, view, zoom);
    if (tall) {
      wantedDown = clampPan(panDown + event.deltaY / zoom, turned(bounds), turned(view), zoom);
    }
  };

  const ARROWS: Record<string, Direction> = {
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowUp: "up",
    ArrowDown: "down",
  };
  const keydown = (event: KeyboardEvent) => {
    const direction = ARROWS[event.key];
    if (event.key === "Escape" || event.key === "Enter") {
      toggleOverview();
    } else if (direction !== undefined) {
      if ((direction === "up" || direction === "down") && neighbor(columns, active, direction) === undefined) {
        focusWorkspace(direction);
      } else {
        move(direction);
      }
    } else {
      return;
    }
    event.preventDefault();
  };

  // Closed some other way, such as by a window that took the keyboard.
  $effect(() => {
    if (!overview) {
      drag = undefined;
      dropping = undefined;
      pressed = undefined;
    }
  });

  const mark = $derived.by(() => {
    if (dropping === undefined) {
      return undefined;
    }
    if (dropping === "park") {
      return { x: area.x, y: area.y + bottom + ROW_GAP / 2, width: Math.max(viewWidth, bounds.width), height: gap };
    }
    if (typeof dropping !== "number") {
      return markOf(
        workspaces.flatMap((each) => each.columns),
        boxes,
        dropping,
        gap,
      );
    }
    const room = roomOf(screenOf(workspaces, dropping));
    const row = rows.get(dropping) ?? { y: 0, height: 0 };
    return { x: room.x + scroll, width: gap, y: room.y + row.y, height: row.height };
  });

  const favicons = new SvelteMap<string, string>();
  const tabOf = (key: string): { title: string; icon: string | undefined } => {
    const page = (pages.current ?? []).find((each) => keyOf(each) === key);
    if (page !== undefined) {
      const app = page.isApp && page.appId !== "" ? page.appId : "browser";
      return { title: page.title || page.url, icon: favicons.get(key) || iconOf(app) };
    }
    const native = apps.find((window) => window.appId === key);
    if (native !== undefined) {
      return { title: native.title, icon: iconOf(native.desktopId) };
    }
    const sleeping = asleep.find((each) => each.key === key);
    if (sleeping !== undefined) {
      return { title: sleeping.title || sleeping.url, icon: iconOf(sleeping.isApp ? sleeping.appId : "browser") };
    }
    const drawn = own.find((each) => each.key === key);
    if (drawn !== undefined) {
      return { title: drawn.title, icon: iconOf(drawn.kind) };
    }
    const waiting = starting.find((each) => each.key === key);
    return { title: waiting?.title ?? key, icon: waiting === undefined ? undefined : iconOf(waiting.desktopId) };
  };

  // The wheel over a strip steps through its tabs, one per notch.
  const wheelTabs = (event: WheelEvent, stack: Stack) => {
    event.preventDefault();
    const at = stack.tabs.indexOf(stack.front);
    const next = stack.tabs[(at + Math.sign(event.deltaY || event.deltaX) + stack.tabs.length) % stack.tabs.length];
    if (next !== undefined && next !== stack.front) {
      focus(next);
    }
  };

  // What of a tile shows: its screen's room, in the tile's own pixels. All of
  // it in the overview, which shows one screen, and while it is dragged.
  const clipOf = (key: string, box: Box | undefined, fixed = false): string | undefined => {
    if (box === undefined || overview || key === covering || drag?.key === key) {
      return undefined;
    }
    const room = roomOf(screenOfKey(key));
    const x = box.x - (fixed ? 0 : scroll);
    const top = room.y - box.y;
    const left = room.x - x;
    const bottom = box.y + box.height - room.y - room.height;
    const right = x + box.width - room.x - room.width;
    return top <= 0 && left <= 0 && bottom <= 0 && right <= 0
      ? undefined
      : `inset(${top}px ${right}px ${bottom}px ${left}px)`;
  };
  const coverBox = $derived(covering === undefined ? undefined : placeOf(screenOfKey(covering)).box);

  const translateOf = (key: string, box: Box | undefined, fixed = false) => {
    const by = drag?.key === key ? drag.by : { x: 0, y: 0 };
    return `${(box?.x ?? 0) - (fixed ? 0 : scroll) + by.x}px ${(box?.y ?? 0) + by.y}px`;
  };
</script>

{#snippet still(key: string)}
  {@const url = stills.get(key)}
  {#if url !== undefined}
    <img class="still" src={url} alt="" bind:this={stillImages[key]} />
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="view"
  bind:this={viewElement}
  bind:clientWidth={pageWidth}
  bind:clientHeight={pageHeight}
  style:clip-path={overview
    ? `inset(${area.y}px ${pageWidth - area.x - area.width}px ${pageHeight - area.y - area.height}px ${area.x}px)`
    : undefined}
  style:--cover-x="{coverBox?.x ?? 0}px"
  style:--cover-y="{coverBox?.y ?? 0}px"
  style:--cover-width="{coverBox?.width ?? 0}px"
  style:--cover-height="{coverBox?.height ?? 0}px"
  onpointerdowncapture={metaPress}
  onpointermove={(event) => !overview && dragOver(event)}
  onpointerup={() => {
    if (sizing !== undefined) {
      sizing = undefined;
    } else if (!overview && pressed !== undefined) {
      metaRelease();
    }
  }}
  oncontextmenu={(event) => metaHeld && event.preventDefault()}
  onpointercancel={() => {
    sizing = undefined;
    if (!overview) {
      pressed = undefined;
      drag = undefined;
      dropping = undefined;
    }
  }}
>
  <!-- Two append-only lists, so no element ever moves in the document: a
       moved <webview> reconnects, and its page shows in one view at a time. -->
  <div
    class="strip"
    class:grabbing={metaHeld && !overview}
    bind:this={strip}
    style:transform={camera}
    style:transition={reducedMotion.current ? "none" : `transform ${settle}ms ${SETTLE_CURVE}`}
    style:--zoom={overview ? zoom : 1}
  >
    {#each apps as window (window.appId)}
      {@const isParked = parked.includes(window.appId)}
      {@const floating = isFloatKey(window.appId)}
      {@const box = isParked
        ? parkedBoxes.get(window.appId)
        : floating
          ? floatBox(window.appId)
          : boxes.get(window.appId)}
      {@const popups = popupsOf(list.current, window.appId)}
      <div
        class="tile native"
        class:floating
        class:hidden={box === undefined || behind.has(window.appId) || offView(window.appId)}
        class:covering={window.appId === covering}
        class:menu={popups.some((popup) => popup.window.grab)}
        class:active={window.appId === active}
        class:dragged={window.appId === drag?.key}
        bind:this={tiles[window.appId]}
        style:translate={translateOf(window.appId, box, floating && !isParked)}
        style:clip-path={clipOf(window.appId, box, floating && !isParked)}
        style:width="{box?.width ?? 0}px"
        style:height="{box?.height ?? 0}px"
      >
        <div class="contents">
          <app app-id={window.appId} style:cursor={window.cursorImage ?? window.cursor}></app>
          {@render still(window.appId)}
        </div>
        {#each popups as popup (popup.window.appId)}
          <app
            class="popup"
            app-id={popup.window.appId}
            style:left="{popup.x}px"
            style:top="{popup.y}px"
            style:width="{popup.window.width}px"
            style:height="{popup.window.height}px"
            style:cursor={popup.window.cursorImage ?? popup.window.cursor}
          ></app>
        {/each}
      </div>
    {/each}
    {#each pages.current ?? [] as page (page.id)}
      {@const key = keyOf(page)}
      {@const floating = isFloatKey(key)}
      {@const isParked = parked.includes(key)}
      {@const box = isParked ? parkedBoxes.get(key) : floating ? floatBox(key) : boxes.get(key)}
      {@const drawn = isDrawn(page, floating)}
      <div
        class="tile"
        class:floating
        class:covering={key === covering}
        class:hidden={box === undefined || behind.has(key) || offView(key)}
        class:active={key === active}
        class:dragged={key === drag?.key}
        bind:this={tiles[key]}
        style:translate={translateOf(key, box, floating && !isParked)}
        style:clip-path={clipOf(key, box, floating && !isParked)}
        style:width="{box?.width ?? 0}px"
        style:height="{box?.height ?? 0}px"
      >
        <BrowserWindow
          bind:this={frames[key]}
          window={page}
          {drawn}
          active={key === active}
          fullscreen={fullscreen.has(key)}
          onfullscreen={(on) => setFullscreen(key, on)}
          onfavicon={(url) => favicons.set(key, url)}
          onnewtab={() => newTab(key)}
          onreopen={reopenClosed}
          findTab={(url) => tabShowing(openPages, url, openPageOf(page))}
          onswitch={(to) => {
            focus(to);
            if (blankPage(page.url)) {
              closeKey(key);
            }
          }}
          onfocus={() => {
            active = key;
            windows.focusShell();
          }}
          onfocusrequest={() => focus(key)}
          onmenu={openMenu}
          onfiles={(request) => (choosing = [...choosing, request])}
          onunload={unloads
            ? () => {
                active = key;
                unload();
              }
            : undefined}
        />
        {#if page.isDiscarded && !drawn}
          <div class="asleep" data-domicile-private={page.isPrivate ? "" : undefined}>
            <Sleeper {page} onwake={() => focus(key)} />
          </div>
        {/if}
        {@render still(key)}
      </div>
    {/each}
    {#each asleep as page (page.key)}
      {@const box = boxes.get(page.key) ?? parkedBoxes.get(page.key)}
      <div
        class="tile"
        class:hidden={box === undefined || behind.has(page.key) || offView(page.key)}
        class:active={page.key === active}
        class:dragged={page.key === drag?.key}
        bind:this={tiles[page.key]}
        style:translate={translateOf(page.key, box)}
        style:clip-path={clipOf(page.key, box)}
        style:width="{box?.width ?? 0}px"
        style:height="{box?.height ?? 0}px"
      >
        <Sleeper {page} onwake={() => focus(page.key)} />
      </div>
    {/each}
    {#each starting as window (window.key)}
      {@const box = boxes.get(window.key) ?? parkedBoxes.get(window.key)}
      <div
        class="tile"
        class:hidden={box === undefined || behind.has(window.key) || offView(window.key)}
        class:active={window.key === active}
        bind:this={tiles[window.key]}
        style:translate={translateOf(window.key, box)}
        style:clip-path={clipOf(window.key, box)}
        style:width="{box?.width ?? 0}px"
        style:height="{box?.height ?? 0}px"
      >
        <Sleeper page={{ url: window.desktopId, title: window.title }} onwake={() => focus(window.key)} />
      </div>
    {/each}
    {#each own as window (window.key)}
      {@const box = boxes.get(window.key) ?? parkedBoxes.get(window.key)}
      <div
        class="tile own"
        class:hidden={box === undefined || behind.has(window.key) || offView(window.key)}
        class:active={window.key === active}
        bind:this={tiles[window.key]}
        style:translate={translateOf(window.key, box)}
        style:clip-path={clipOf(window.key, box)}
        style:width="{box?.width ?? 0}px"
        style:height="{box?.height ?? 0}px"
      >
        {@render drawOwn?.(window, {
          active: window.key === active,
          ontitle: (title) => {
            if (title !== window.title) {
              own = own.map((each) => (each.key === window.key ? { ...each, title } : each));
            }
          },
          onclose: () => closeKey(window.key),
          onfocus: () => {
            if (active !== window.key) {
              focus(window.key);
            }
          },
        })}
      </div>
    {/each}
    {#each tabStrips as { stack, box } (stack.tabs[0])}
      <div
        class="tabs"
        class:hidden={offView(stack.front)}
        role="tablist"
        tabindex="-1"
        bind:this={tiles[`tabs:${stack.tabs[0]}`]}
        style:translate={translateOf(stack.front, box)}
        style:clip-path={clipOf(stack.front, box)}
        style:width="{box.width}px"
        style:height="{box.height}px"
        style:--least="{tabWidth}px"
        style:--tab-gap="{TAB_GAP}px"
        onwheel={(event) => wheelTabs(event, stack)}
      >
        {#each stack.tabs as tab (tab)}
          {@const { title, icon } = tabOf(tab)}
          <!-- A middle click closes the tab's window, as in a browser. -->
          <div
            role="tab"
            tabindex="-1"
            class="tab"
            data-domicile-private={isPrivateKey(tab) ? "" : undefined}
            class:front={tab === stack.front}
            class:focused={tab === active}
            aria-selected={tab === stack.front}
            {title}
            onmousedown={(event) => event.preventDefault()}
            onauxclick={(event) => {
              if (event.button === 1) {
                closeKey(tab);
              }
            }}
          >
            <button type="button" class="label" tabindex="-1" onclick={() => focus(tab)}>
              {#if icon !== undefined && icon !== ""}<img src={icon} alt="" />{/if}<span>{title}</span>
            </button>
            <button type="button" class="shut" tabindex="-1" aria-label="Close {title}" onclick={() => closeKey(tab)}>
              {"\u{f0156}"}
            </button>
          </div>
        {/each}
      </div>
    {/each}
    {#if overview}
      {#each workspaces.filter((each) => each.screen === here && isEmpty(each)) as { id } (id)}
        {@const row = rows.get(id)}
        <div
          class="empty"
          class:shown={id === shown}
          style:translate="{area.x - scroll}px {area.y + (row?.y ?? 0)}px"
          style:transition={reducedMotion.current ? "none" : `translate ${settle}ms ${SETTLE_CURVE}`}
          style:width="{viewWidth}px"
          style:height="{row?.height ?? 0}px"
        ></div>
      {/each}
    {/if}
    {#if (overview || drag !== undefined) && mark !== undefined}
      <div
        class="mark"
        class:into={typeof dropping === "object" && dropping.side === "into"}
        style:translate="{mark.x - scroll}px {mark.y}px"
        style:width="{mark.width}px"
        style:height="{mark.height}px"
      ></div>
    {/if}
  </div>
  {#if overview}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="layer"
      role="dialog"
      aria-label="Overview"
      tabindex="-1"
      bind:this={layer}
      style:left="{area.x}px"
      style:top="{area.y}px"
      style:width="{viewWidth}px"
      style:height="{viewHeight}px"
      onpointerdown={press}
      onpointermove={dragOver}
      onpointerup={release}
      onpointercancel={() => {
        pressed = undefined;
        drag = undefined;
        dropping = undefined;
      }}
      onwheel={wheel}
      onkeydown={keydown}
    ></div>
  {/if}
</div>

<!-- On the screen with the keyboard, as a size container: what is fixed in it is placed on that screen. -->
<div
  class="here"
  data-screen={here}
  style:left="{placeOf(here).box.x}px"
  style:top="{placeOf(here).box.y}px"
  style:width="{placeOf(here).box.width}px"
  style:height="{placeOf(here).box.height}px"
>
  {#if choosing[0] !== undefined}
    {@const request = choosing[0]}
    {#key request}
      <FileChooser body={chooserOf(request)} answer={answerFiles(request)} />
    {/key}
  {/if}

  {#if menu !== undefined}
    {#key menu}
      <Menu entries={menu.entries} x={menu.x} y={menu.y} label="Page" onclose={() => closeMenu(menu)} />
    {/key}
  {/if}
</div>

<style>
  .grabbing {
    cursor: grab;
  }

  .grabbing :global(app),
  .grabbing :global(webview) {
    pointer-events: none;
  }

  /* The page, from its corner. Only what is drawn on it takes the pointer, so
     the bars and wallpaper of every screen show through. */
  .view,
  .here {
    position: absolute;
    pointer-events: none;
  }

  .view {
    inset: 0;
    overflow: hidden;
  }

  .here {
    container-type: size;
  }

  .tile,
  .tabs,
  .layer,
  .here > :global(*) {
    pointer-events: auto;
  }

  .strip {
    position: absolute;
    inset: 0;
    transform-origin: 0 0;
  }

  .layer {
    position: absolute;
    z-index: 1;
    outline: none;
  }

  .empty {
    position: absolute;
    top: 0;
    left: 0;
    border: calc(1px / var(--zoom, 1)) solid #45475a;
    border-radius: 8px;
    box-sizing: border-box;
  }

  .empty.shown {
    border: calc(2px / var(--zoom, 1)) solid #74c7ec;
  }

  .mark {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 2;
    border-radius: 4px;
    background: #a6e3a1;
  }

  /* Over the window the dragged one joins as a tab. */
  .mark.into {
    opacity: 0.35;
  }

  .dragged {
    z-index: 3;
    opacity: 0.8;
  }

  .tabs {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--tab-gap);
    padding-bottom: var(--tab-gap);
    box-sizing: border-box;
    transform-origin: 0 0;
  }

  .tab {
    display: flex;
    flex: 1 1 0;
    /* A strip narrower than one tab holds one per row. */
    min-width: min(var(--least), 100%);
    box-sizing: border-box;
    align-items: center;
    gap: 2px;
    padding: 0 4px 0 10px;
    border-radius: 6px 6px 0 0;
    background: #181825;
    color: #a6adc8;
    font:
      12px "Hack Nerd Font",
      monospace;
  }

  .tab button {
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .label {
    display: flex;
    flex: 1;
    min-width: 0;
    height: 100%;
    align-items: center;
    gap: 6px;
    padding: 0;
  }

  .shut {
    flex: none;
    width: 18px;
    height: 18px;
    padding: 0;
    border-radius: 4px;
    line-height: 18px;
    opacity: 0;
  }

  .tab:hover .shut,
  .tab.front .shut {
    opacity: 0.7;
  }

  .shut:hover {
    background: #45475a;
    opacity: 1 !important;
  }

  .tab:hover {
    background: #313244;
  }

  .tab.front {
    background: #313244;
    color: #cdd6f4;
  }

  .tab.front.focused {
    box-shadow: inset 0 2px 0 #74c7ec;
  }

  .tab img {
    width: 16px;
    height: 16px;
    flex: none;
  }

  .tab span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .tile {
    position: absolute;
    top: 0;
    left: 0;
    border-radius: 8px;
    overflow: hidden;
    /* The settle's transform scales and moves from the tile's corner. */
    transform-origin: 0 0;
  }

  /* Only its contents are clipped: a menu may reach past its window. */
  .native {
    overflow: visible;
  }

  .contents {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
  }

  .popup {
    position: absolute;
    z-index: 2;
  }

  /* Over its neighbors, and over floating windows. */
  .menu {
    z-index: 2;
  }

  /* Not placed yet. A page under display: none stays mounted, as a
     background tab. */
  .hidden {
    display: none;
  }

  .floating {
    z-index: 1;
    box-shadow: 0 8px 32px #000a;
  }

  /* Its whole screen, over the bar, under what opens over windows. */
  .tile.covering {
    z-index: 5;
    width: var(--cover-width) !important;
    height: var(--cover-height) !important;
    translate: var(--cover-x) var(--cover-y) !important;
    border-radius: 0;
  }

  .covering::after {
    display: none;
  }

  .asleep {
    position: absolute;
    inset: 0;
  }

  /* Over the window: a native window is a layer that would cover an inset
     outline, and the view clips one drawn outside. */
  .active::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 1;
    border: calc(2px / var(--zoom, 1)) solid #74c7ec;
    border-radius: inherit;
    pointer-events: none;
  }

  app {
    display: block;
    width: 100%;
    height: 100%;
  }

  /* Stretched to the tile's new box; the settle's scale takes it back to its
     own size. Under the active outline, which comes after it. */
  .still {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
