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

  The shell acts on it through the WindowManager it provides (manager.ts),
  which this attaches to while mounted. Bind keys to `move`, `close`, `park`,
  `refocus` and niri's column actions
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
  import { PreviewedWindow } from "@domicile-desktop/sdk/previewed-window";
  import {
    Latest,
    contains,
    deskArea,
    deskRect,
    failed,
    offsetIn,
    marksMotion,
    type Motion,
    payOwed,
    pointerAt,
    rectOf,
    useDomicile,
    useTimers,
    watch,
  } from "@domicile-svelte/svelte";
  import { onDestroy, type Snippet, tick, untrack } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { BrowserWindow, BrowsingHistory, provideHistory } from "@domicile-svelte/browser";
  import { type OpenPage, recordable, sightings, tabShowing } from "@domicile-svelte/browser/visits";

  import { followAppBounds, overlaps } from "./app-bounds.svelte";
  import { followWindowStates } from "./window-states.svelte";
  import { columnOf, type Direction, neighbor, shownNear, type Stack, stacksIn, stripHeight } from "./columns";
  import { boundsOf, dropAt, markOf, parkedRow, ROW_GAP, type Size, zoomFor } from "./overview";
  import { Camera } from "./camera.svelte";
  import { followConfinement } from "./confinement.svelte";
  import { followed, type Follower, landing } from "./follow";
  import { type Listed, useWindowManager, type WorkspaceTarget } from "./manager";
  import { Dragging, type Target } from "./dragging.svelte";
  import { type Frame, focusStep } from "./focus-step";
  import { MetaKey } from "./meta-key.svelte";
  import { type FloatRule, openedFloating } from "./floating";
  import { fromPage, fromRoom, lift, type Look, toPage } from "./lens";
  import { drawnBox, type Offsets, type Placed, placementOf } from "./placement";
  import { Floats } from "./floats.svelte";
  import { popupsOf } from "./popups";
  import { Serial } from "./serial";
  import { Settling } from "./settle.svelte";
  import PageAsks from "./PageAsks.svelte";
  import Sleeper from "./Sleeper.svelte";
  import Room from "./Room.svelte";
  import TabStrip from "./TabStrip.svelte";
  import Tile from "./Tile.svelte";
  import { LastSession, WAKE_LIMIT_MS } from "./last-session.svelte";
  import { Presence } from "./presence.svelte";
  import { Stills } from "./stills.svelte";
  import * as S from "./strip";
  import { type FrameSample, frameTrace, quad, tileSamples } from "./frame-trace";
  import { isEmpty, placeAll, rowAt, rowsOf, screenOf, widest, windowsOf, workspaceOf } from "./workspaces";

  const {
    width = 1 / 2,
    presets = [1 / 3, 1 / 2, 2 / 3],
    gap = 8,
    framed = true,
    settle = 220,
    letGoAfter = 5 * 60_000,
    covered = false,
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
    /** The shell draws over every window: no page is shown, and each may be let go. */
    covered?: boolean;
    /** A new column's width, as a proportion of the view's. */
    width?: number;
    /** The widths `cycleWidth` steps through, narrowest first. */
    presets?: readonly number[];
    gap?: number;
    /** Rounded tiles with a ring on the active one. Off where every window fills the view, as on a phone. */
    framed?: boolean;
  } = $props();

  const domicile = useDomicile();
  const timers = useTimers();
  const { browser, capture, extensions, files, pointer, session: lock, windows } = domicile;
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
  // for the address bar to suggest.
  const browsing = provideHistory(new BrowsingHistory(files, lock, timers));
  let sighted: { id: string; url: string; title: string; isPrivate: boolean; isApp: boolean }[] | undefined;
  $effect(() => {
    const now = listed.current?.map(({ id, url, title, isPrivate, isApp }) => ({ id, url, title, isPrivate, isApp }));
    if (now === undefined) {
      return;
    }
    untrack(() => {
      for (const { url, title, counted } of sightings(sighted, now)) {
        browsing.record(url, title, counted);
      }
      sighted = now;
    });
  });

  // A browser window's key; a native window's is its appId.
  const keyOf = (page: Page) => `browser:${page.id}`;
  const pageOf = (key: string) => (pages.current ?? []).find((page) => keyOf(page) === key);
  /** Whether `key` is a private page's: what shows its title is marked for agents never to see. */
  const isPrivateKey = (key: string) => pageOf(key)?.isPrivate === true;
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

  // Whether each client window opened floating, decided at its first frame.
  let decided = $state.raw<ReadonlyMap<string, boolean>>(new Map());
  $effect.pre(() => {
    const now = apps;
    const rules = floatRules;
    decided = openedFloating(
      untrack(() => decided),
      now,
      rules,
    );
  });
  const afloat = new Floats({
    opens: (key) => {
      const page = pageOf(key);
      return page === undefined ? decided.get(key) === true : floats(page);
    },
    wanted: (key) => {
      const page = pageOf(key);
      const window = apps.find((each) => each.appId === key);
      return page !== undefined
        ? page
        : window === undefined
          ? undefined
          : {
              width: window.width ?? window.minWidth ?? undefined,
              height: window.height ?? window.minHeight ?? undefined,
            };
    },
    roomOf: (key) => roomOf(screenOfKey(key)),
    placeOf: (key) => {
      const id = workspaceOf(workspaces, key) ?? shown;
      return { room: roomOf(screenOf(workspaces, id)), y: rows.get(id)?.y ?? 0 };
    },
  });
  const isFloatKey = (key: string): boolean => afloat.isFloating(key);
  // Closed windows' float state goes with them.
  $effect(() => {
    afloat.keepOnly(new Set([...(pages.current ?? []).map(keyOf), ...apps.map((window) => window.appId)]));
  });

  // With no screens given, one the window's size.
  const whole = (): ScreenPlace => {
    const { width, height } = deskArea();
    const box = { x: 0, y: 0, width, height };
    return { name: "page", box, room: box };
  };
  const screens = $derived(placed.length === 0 ? [whole()] : placed);
  const names = $derived(screens.map(({ name }) => name));
  const placeOf = (screen: string | undefined): ScreenPlace =>
    screens.find(({ name }) => name === screen) ?? screens[0] ?? whole();
  const roomOf = (screen: string | undefined): Box => placeOf(screen).room;

  const session = new LastSession(
    {
      pages: () => pages.current,
      apps: () => apps,
      keyOf,
      workspaces: () => workspaces,
      shown: () => shown,
      shownOn: () => strip.shownOn,
      columns: () => columns,
      parked: () => parked,
      active: () => active,
      overview: () => overview,
      firstScreen: () => names[0] ?? "page",
      isNew: (key) => S.isNew(strip, key),
      restore: (all, show, lastParked, alsoShown) => act(S.restored, all, show, lastParked, alsoShown),
      rename: (from, to) => {
        retagged(S.renamed, from, to);
        afloat.rename(from, to);
      },
      focus: (key) => focus(key),
      quiet: (key) => retagged(S.quieted, key),
    },
    domicile,
    timers,
  );
  // The windows the shell draws itself, oldest first.
  let own = $state.raw<OwnWindow[]>([]);
  let ownOpened = 0;
  const isOwn = (key: string) => own.some((each) => each.key === key);

  const env = $derived.by((): S.Env => {
    const open = {
      tiled: [
        ...apps.map((window) => window.appId).filter((key) => !isFloatKey(key)),
        ...(pages.current ?? []).map(keyOf).filter((key) => !isFloatKey(key)),
        ...session.asleep.map(({ key }) => key),
        ...session.starting.map(({ key }) => key),
        ...own.map(({ key }) => key),
      ],
      floating: [...(pages.current ?? []).map(keyOf), ...apps.map((window) => window.appId)].filter(isFloatKey),
    };
    const origins = new Map<string, S.Origin>([
      ...(pages.current ?? []).map((page): [string, S.Origin] => [
        keyOf(page),
        {
          ...(page.opener === undefined ? {} : { opener: `browser:${page.opener}` }),
          ...(page.agent === undefined ? {} : { agent: page.agent }),
        },
      ]),
      ...apps.map((window): [string, S.Origin] => [
        window.appId,
        {
          ...(window.transientFor === undefined ? {} : { parent: window.transientFor }),
          ...(window.heldBy === undefined ? {} : { agent: window.heldBy }),
        },
      ]),
    ]);
    const natives = new Set(apps.map((window) => window.appId));
    return {
      screens: screens.map(({ name, room }) => ({ name, room })),
      open,
      width,
      presets,
      gap,
      tabWidth,
      pages: pages.current?.map((page) => ({
        key: keyOf(page),
        url: page.url,
        profile: page.profile,
        kept: !page.isPrivate && !page.isApp && recordable(page.url),
      })),
      origins,
      echoes: (key) => natives.has(key),
    };
  });

  // svelte-ignore state_referenced_locally
  let strip = $state.raw(S.initial(env));
  // Counts each time the overview opens or closes, so a step that waits can
  // tell a newer one came first. Every write of `strip` goes through `commit`.
  let overviewFlips = 0;
  const commit = (next: S.Strip) => {
    const was = untrack(() => strip);
    if (next.overview !== was.overview) {
      overviewFlips += 1;
    }
    if (next.overview !== was.overview || next.active !== was.active || next.workspaces !== was.workspaces) {
      frameTrace.event("strip", {
        overview: next.overview,
        active: next.active ?? null,
        placed: next.workspaces !== was.workspaces,
      });
    }
    strip = next;
  };
  // Every action, in the order it came: one that waits for stills holds the rest.
  // Declared before the effects that queue on it: a first run can queue at once.
  const actions = new Serial(failed("[windows] action"));
  // Before the DOM update, so a window that opens is drawn in its place at
  // once. The desktop's focus report is input like a key, so it waits its
  // turn: a click during a waiting rearrange must not change what that
  // rearrange acts on. Its turn reads the report then, not now.
  $effect.pre(() => {
    const now = env;
    const key = focused.current;
    untrack(() => {
      commit(S.stepped(strip, now, strip.reported));
      if (key !== strip.reported) {
        actions.run(() => commit(S.stepped(strip, env, focused.current)));
      }
    });
  });

  type Action<A extends unknown[]> = (strip: S.Strip, env: S.Env, ...args: A) => S.Strip;
  // By export name: a minified build renames the functions themselves.
  const actionNames = new Map<unknown, string>(Object.entries(S).map(([name, value]) => [value, name]));
  const traced = (how: string, action: unknown, args: readonly unknown[]) =>
    frameTrace.event("act", { how, action: actionNames.get(action) ?? "?", args });
  const act = <A extends unknown[]>(action: Action<A>, ...args: A) =>
    actions.run(() => {
      traced("act", action, args);
      commit(S.acted(strip, env, action, ...args));
    });
  // A window focused from the keyboard: the pointer follows it, where `warps`.
  const warpNow = <A extends unknown[]>(action: Action<A>, ...args: A) => {
    traced("warping", action, args);
    commit(S.warped(strip, S.acted(strip, env, action, ...args)));
  };
  const warping = <A extends unknown[]>(action: Action<A>, ...args: A) => actions.run(() => warpNow(action, ...args));
  // A change that moves no keyboard, in order with the actions: a click
  // during a waiting rearrange must not change what that rearrange acts on.
  const quietly = <A extends unknown[]>(action: Action<A>, ...args: A) =>
    actions.run(() => {
      traced("quietly", action, args);
      commit(S.normalized(action(strip, env, ...args), env));
    });
  // A window's identity, which belongs with the desktop's input, not the
  // actions: the next input fold must see a renamed key already renamed.
  const retagged = <A extends unknown[]>(action: Action<A>, ...args: A) => {
    traced("retagged", action, args);
    commit(S.normalized(action(strip, env, ...args), env));
  };
  const focus = (key: string) => act(S.focus, key);

  const { workspaces, active, parked, overview } = $derived(strip);
  const here = $derived(S.hereOf(strip, env));
  const shown = $derived(S.shownOf(strip, env));
  const columns = $derived(S.columnsOf(strip, shown));
  // The overview draws every strip unscrolled, so the shown one's scroll there
  // would only move the whole picture when another workspace is shown.
  const scroll = $derived(overview ? 0 : (strip.scrolls.get(shown) ?? 0));
  const screenOfKey = (key: string | undefined) => screenOf(workspaces, workspaceOf(workspaces, key));
  // The room of the screen with the keyboard.
  const area = $derived(roomOf(here));
  const viewWidth = $derived(area.width);
  const viewHeight = $derived(area.height);
  const sizesOf = (screen: string) => S.sizesOf(env, screen);
  const sizes = $derived(sizesOf(here));

  // How far a workspace swipe has moved the tiles of a screen, down, in page pixels.
  let pull = $state<{ screen: string; y: number }>();
  // The part of the view's height that an empty workspace takes in the overview.
  const EMPTY = 0.2;
  // Each screen's, down from its room's top; the overview spreads every
  // screen's, down from its first workspace, so showing another moves no row.
  const rows = $derived(
    new Map(
      names.flatMap((name) => {
        const { height } = roomOf(name);
        const wide = overview;
        const own = workspaces.filter((each) => each.screen === name);
        return [
          ...rowsOf(own, (wide ? own[0]?.id : strip.shownOn.get(name)) ?? -1, {
            height,
            gap: wide ? ROW_GAP : gap,
            empty: wide ? height * EMPTY : height,
          }),
        ];
      }),
    ),
  );
  const rowsOn = (screen: string) => new Map([...rows].filter(([id]) => screenOf(workspaces, id) === screen));
  // In page pixels and the shown strip's `scroll`: each screen's strip as its
  // own scroll leaves it, in its room. The overview draws every strip of its
  // screen from the same edge.
  const boxes = $derived(
    placeAll(workspaces, sizesOf, rows, (each) => {
      const { x, y } = roomOf(each.screen);
      return { x: x + (overview ? 0 : scroll - (strip.scrolls.get(each.id) ?? 0)), y };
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
  // Each tab's stack's strip, which a tab coming to the front moves with.
  const tabStripOf = $derived(
    new Map(stacks.flatMap((stack) => stack.tabs.map((key): [string, string] => [key, `tabs:${stack.tabs[0]}`]))),
  );
  // Fullscreen windows. One fills the screen while it is the active window,
  // and keeps its place on the strip.
  const covering = $derived(
    !overview && active !== undefined && strip.fullscreen.includes(active) ? active : undefined,
  );

  /** Open a window the shell draws, of `kind`, at `start`; it takes the keyboard once placed. */
  const openOwn = (kind: string, start = "", title = kind) => {
    ownOpened += 1;
    const key = `own:${kind}:${ownOpened}`;
    own = [...own, { key, kind, start, title }];
    act(S.want, key);
  };

  // While a page has the keyboard, keys never reach the shell's document, so
  // a native window cannot get them: the page must let go first.
  const releasePage = () => {
    const page = document.activeElement;
    if (page instanceof HTMLElement && page.closest(".browser") !== null) {
      page.blur();
    }
  };

  // bind:this sets a closed page's entry to null.
  const frames: Record<string, BrowserWindow | null> = {};
  const isShellDrawn = (key: string) =>
    session.asleep.some((each) => each.key === key) || session.isStarting(key) || isOwn(key);

  // Each focus the strip owes takes a turn; one put off to the next render
  // gives up if a newer one came meanwhile.
  const focusTurns = new Latest();
  const frameOf = (key: string): Frame | undefined => {
    const page = pageOf(key);
    if (page === undefined) {
      return undefined;
    }
    // A page that closed before its frame mounted, as a popup can, has none.
    const frame = frames[key];
    if (frame === undefined || frame === null) {
      return "gone";
    }
    return isDrawn(page) ? "now" : "later";
  };
  const perform = (owed: S.Owed) => {
    frameTrace.event("owed", { owed });
    if (owed.kind === "open") {
      browser.open(owed.url, owed.profile === undefined ? {} : { profile: owed.profile });
      const ask = owed.ask;
      if (ask !== undefined) {
        timers.after(WAKE_LIMIT_MS, () => act(S.askLapsed, ask));
      }
      return;
    }
    const current = focusTurns.take();
    const step = focusStep(owed, { overview, shellDrawn: isShellDrawn, frameOf });
    switch (step.kind) {
      case "overview":
        windows.focusShell();
        layer?.focus();
        return;
      case "release":
        releasePage();
        return;
      case "shell":
        releasePage();
        windows.focusShell();
        return;
      case "native":
        releasePage();
        windows.focus(step.key);
        return;
      case "page": {
        windows.focusShell();
        const frame = frames[step.key];
        if (step.frame === "now") {
          frame?.focus();
        } else if (step.frame === "later") {
          // Its page is drawn on the next render.
          void tick().then(() => current() && frame?.focus());
        }
        return;
      }
    }
  };

  // What the strip owes the desktop, once the DOM shows the state that owes it.
  payOwed(
    () => strip,
    commit,
    (owed) => {
      for (const each of S.payable(owed)) {
        perform(each);
      }
      const warp = owed.findLast((each) => each.kind === "focus" && each.warp);
      if (warps && warp?.kind === "focus") {
        warpTo(warp.key);
      }
    },
  );

  const inView = (key: string) => boxes.has(key) && shownBox(key) !== undefined;
  const floatInView = (key: string) => {
    const id = workspaceOf(workspaces, key);
    return id !== undefined && strip.shownOn.get(screenOf(workspaces, id) ?? "") === id;
  };
  const stills = new Stills((key) => previewOf(key));
  $effect(() => {
    const open = new Set([...apps.map((window) => window.appId), ...(pages.current ?? []).map(keyOf)]);
    untrack(() => stills.keepOnly(open));
  });
  const presence = new Presence(
    {
      pages: () => pages.current,
      keyOf,
      inView,
      floatInView,
      isFloating: isFloatKey,
      overview: () => overview,
      covered: () => covered,
      after: () => letGoAfter,
      stills,
      moving: (key) => isMoving(key),
      active: () => active,
    },
    domicile,
    timers,
  );
  const { unloads } = presence;
  const isDrawn = (page: Page) => presence.isDrawn(page);

  // The bar shows, and keys run, the extensions of the profile of the page last
  // focused. An Electron app's page is in none.
  const profile = $derived(active === undefined ? undefined : pageOf(active)?.profile);
  $effect(() => {
    if (profile !== undefined) {
      extensions.setProfile(profile);
    }
  });

  /** Open the browser window closed last again, in the stack it was in. */
  const reopenClosed = () => act(S.reopen);

  // A rearrangement that resizes a window draws a still of it first (see
  // settle.svelte.ts), so it waits for the stills, and the actions after it wait too.
  const rearrange = <A extends unknown[]>(action: Action<A>, ...args: A): Promise<void> =>
    actions.after(
      () =>
        settling.coverResized(S.resized(strip, S.acted(strip, env, action, ...args), env), (key) => stills.take(key)),
      () => {
        traced("rearrange", action, args);
        commit(S.acted(strip, env, action, ...args));
      },
    );

  const exists = (key: string) =>
    apps.some((window) => window.appId === key) || pageOf(key) !== undefined || isShellDrawn(key);

  /** Give the keyboard back to the window that last held it, or to the overview. */
  const refocus = () => act(S.refocus);

  /** Focus the neighbor of the active window in `direction`; past the strip's end, the screen beside. */
  const move = (direction: Direction) => warping(S.move, direction);

  /** Give the keyboard to the screen left or right, or by name: its shown workspace's window that held it last. */
  const focusScreen = (target: string) => warping(S.focusScreen, target);

  /** Move the active window's column to the screen left or right, or by name, onto the workspace it shows. */
  const moveToScreen = (target: string) => void rearrange(S.moveToScreen, target);

  /** The screen the window with the keyboard is on, by name. */
  const focusedScreen = (): string => here;

  /** The screen a fullscreen window fills, if one does. */
  const coveredScreen = (): string | undefined => (covering === undefined ? undefined : screenOfKey(covering));

  /** Every workspace of `screen` from the top, and whether it is the one it shows. */
  const listWorkspaces = (screen = here): { id: number; shown: boolean; empty: boolean }[] =>
    S.listWorkspaces(strip, env, screen);

  /** Show a workspace of `screen`, and focus its window that held the keyboard last. */
  const focusWorkspace = (target: WorkspaceTarget, screen = here) => warping(S.focusWorkspace, target, screen);

  /**
   * Show the workspace above or below as a gesture goes: the strips move
   * with it, either way, and the one it ends nearer to, or flicks toward,
   * is shown.
   */
  const followWorkspace = (toward: "up" | "down"): Follower | undefined => {
    if (overview || settling.gesturing) {
      return undefined;
    }
    const screen = here;
    const from = shown;
    const allowed = {
      ahead: S.idOf(strip, env, "down", screen) !== from,
      back: S.idOf(strip, env, "up", screen) !== from,
    };
    const stride = (rows.get(from)?.height ?? roomOf(screen).height) + gap;
    const sign = toward === "down" ? 1 : -1;
    let moved = 0;
    settling.follow();
    return {
      update: (progress) => {
        moved = followed(progress * sign, allowed);
        pull = { screen, y: -moved * stride };
      },
      end: (velocity, canceled) => {
        const step = canceled ? 0 : landing(moved, velocity * sign, allowed);
        // One turn lets go and lands, so a queued rearrange never shows the
        // strip back where it began before the workspace it lands on.
        actions.run(() => {
          settling.stop();
          pull = undefined;
          if (step !== 0) {
            warpNow(S.focusWorkspace, step === 1 ? "down" : "up", screen);
          }
        });
      },
    };
  };

  /**
   * Make workspace `target` agent seat `agent`'s own: the windows it opens
   * from now on open there. Shows nothing; the user stays where they are.
   */
  const chooseAgentWorkspace = (agent: string, target: number) => act(S.chooseAgentWorkspace, agent, target);

  /**
   * Move the active window's column to a workspace, and show it there. Up
   * from the first, it gets a new first workspace of its own.
   */
  const moveToWorkspace = (target: WorkspaceTarget) => void rearrange(S.moveToWorkspace, target);

  /**
   * Go `direction`: focus the window that way. Past the strip's end, the
   * screen beside; past the column's end, the workspace below or above.
   */
  const go = (direction: Direction) => warping(S.go, direction);

  /**
   * Carry the active window `direction`, out of what it shares on the way
   * (see `carried` in columns.ts). Past the strip's end its column goes to the
   * screen beside; past the column's end it goes to the workspace below or
   * above.
   */
  const carry = (direction: Direction) => void rearrange(S.carry, direction);

  /** Join the active window to its neighbor `direction` (see `joined` in columns.ts). */
  const join = (direction: Direction) => void rearrange(S.join, direction);

  /** Move the active window up or down in its column, or from its end to the next workspace. */
  const moveWindowOrToWorkspace = (direction: "up" | "down") => void rearrange(S.moveWindowOrToWorkspace, direction);

  const closeKey = (key: string) => {
    const page = pageOf(key);
    if (page !== undefined) {
      browser.close(page.id);
    } else if (session.asleep.some((each) => each.key === key)) {
      session.doze(key);
    } else if (session.isStarting(key)) {
      session.stopWaiting(key);
    } else if (isOwn(key)) {
      own = own.filter((each) => each.key !== key);
    } else if (exists(key)) {
      windows.close(key);
    }
  };

  /** Ask the active window to close: the one active at its turn, after the steps that wait. */
  const close = () => {
    actions.run(() => {
      if (strip.active !== undefined) {
        closeKey(strip.active);
      }
    });
  };
  /** Close the window `key`, as `close` does the active one. */
  const closeWindow = (key: string) => closeKey(key);

  /** Focus the first or last column, in the active window's row. */
  const moveToEdge = (end: "first" | "last") => warping(S.moveToEdge, end);

  /** niri's consume-or-expel-window-left and -right on the active window. */
  const consumeOrExpel = (side: "left" | "right") => void rearrange(S.consumeOrExpel, side);

  /** The next column's top window joins the active window's column. */
  const consume = () => void rearrange(S.consume);

  /** The active window leaves its column for a column of its own on the right. */
  const expel = () => void rearrange(S.expel);

  /** Move the active window's column one place, or to an end of the strip. */
  const moveColumn = (to: "left" | "right" | "first" | "last") => void rearrange(S.moveColumn, to);

  /** Move the active window up or down in its column. */
  const moveWindow = (direction: "up" | "down") => void rearrange(S.moveWindow, direction);

  /**
   * The mirror of `consumeOrExpel` for stacks: the active window joins the
   * stack beside it, or leaves its own for a column on that side.
   */
  const stackOrUnstack = (side: "left" | "right") => void rearrange(S.stackOrUnstack, side);

  /** The next column's top window joins the active window's stack. */
  const pullIntoStack = () => void rearrange(S.pullIntoStack);

  /** The active window leaves its stack for a cell of its own under it. */
  const unstack = () => void rearrange(S.unstack);

  /** Focus the tab before or after the active window in its stack. */
  const focusTab = (side: "previous" | "next") => warping(S.focusTab, side);

  /** Focus the `n`th tab, from 1, of the active window's stack; past the last, the last. */
  const focusNthTab = (n: number) => warping(S.focusNthTab, n);

  /** Open a blank page as a tab of `key`'s stack, right after it, in its profile. */
  const newTab = (key = active) => act(S.askTab, key);

  /** Move the active window one place in its stack. */
  const moveTab = (side: "previous" | "next") => void rearrange(S.moveTab, side);

  /** Maximize the active window's column, or give it back its width. */
  const maximize = () => void rearrange(S.maximize);

  /** Fill the screen with the active window, or put it back on the strip. */
  const toggleFullscreen = () => act(S.toggleFullscreen);

  /** Step the active window's column through `presets`. */
  const cycleWidth = () => void rearrange(S.cycleWidth);

  /** Scroll the active window's column to the middle of the view. */
  const center = () => act(S.center);

  /** Take the active window off the strip, and focus its neighbor. */
  const park = () => act(S.park);

  const isMaximized = (key: string) =>
    workspaces.some((each) => each.columns[columnOf(each.columns, key)]?.full === true);

  followWindowStates(
    {
      apps: () => apps,
      pages: () => pages.current,
      keyOf,
      isFullscreen: (key) => strip.fullscreen.includes(key),
      isMaximized,
      isParked: (key) => parked.includes(key),
      setFullscreen: (key, on) => act(S.setFullscreen, key, on),
      setMaximized: (key, on) => void rearrange(S.setMaximized, key, on),
      minimize: (key) => act(S.park, key),
      show: (key) => show(key),
    },
    domicile,
  );
  // The lock screen covers every window, so none draws until unlock. Not
  // `!== false`: a page that does not know yet would hide every window.
  const locked = watch(lock, "lockchange", () => lock.locked);
  followAppBounds(
    { apps: () => apps, shownBox: (appId) => (locked.current === true ? undefined : shownBox(appId)) },
    domicile,
  );

  // Longer than the engine takes to hear that no view shows a page.
  const HIDDEN_MS = 1000;

  /** Park the active window, and free its page's memory until it is shown. */
  const unload = (asked?: string) =>
    actions.run(() => {
      const key = asked ?? strip.active;
      const page = key === undefined ? undefined : pageOf(key);
      if (key === undefined || page === undefined || !unloads) {
        return;
      }
      act(S.park, key);
      presence.letGo(key);
      timers.after(HIDDEN_MS, () => {
        if (strip.parked.includes(key)) {
          browser.discard(page.id);
        }
      });
    });

  /** Bring `key` back, parked or not, and give it the keyboard. */
  const show = (key: string) => act(S.show, key);

  /** Every open window, the strip's first and then the parked. */
  const listing = (): Listed[] => {
    const native = apps.map((window) => ({
      key: window.appId,
      title: window.title,
      app: window.desktopId,
      private: false,
    }));
    const browsers = (pages.current ?? []).map((page) => ({
      key: keyOf(page),
      title: page.title || page.url,
      // An app window's id is its desktop entry's, as croshome writes them;
      // an app module's window has none, and is no browser either.
      app: page.isApp ? page.appId : "browser",
      private: page.isPrivate,
    }));
    // The session keeps no private page, so none sleeps.
    const sleeping = session.asleep.map(({ key, title, url, isApp, appId }) => ({
      key,
      title: title || url,
      app: isApp ? appId : "browser",
      private: false,
    }));
    const drawn = own.map(({ key, kind, title }) => ({ key, title, app: kind, private: false }));
    const order = workspaces.flatMap(windowsOf);
    return [...native, ...browsers, ...sleeping, ...drawn]
      .map((window) => ({ ...window, parked: parked.includes(window.key) }))
      .sort((a, b) => Number(a.parked) - Number(b.parked) || order.indexOf(a.key) - order.indexOf(b.key));
  };

  /** Every open window, the one that held the keyboard last first, as a phone's Recents lists them. */
  const recent = (): Listed[] => S.recentFirst(listing(), strip);

  // A window that comes to show where nothing was drawn, as a hidden tab or
  // an unparked window, moves in with what shows near it.
  const settling = new Settling(
    () => settle,
    (key) => {
      const columns = workspaces.find((each) => columnOf(each.columns, key) !== -1)?.columns ?? [];
      const strip = tabStripOf.get(key);
      return [...(strip === undefined ? [] : [strip]), ...shownNear(columns, key)];
    },
  );
  // Pictures of windows a change resizes, to cover them while they settle,
  // and for a phone's Recents cards.
  const previewOf = (key: string): Promise<string | undefined> | undefined => {
    if (isShellDrawn(key)) {
      return undefined;
    }
    const page = pageOf(key);
    return capture
      .preview(page === undefined ? PreviewedWindow.App(key) : PreviewedWindow.Browser(page.id))
      .then((taken) =>
        taken.match({
          Ok: (still): string | undefined => still,
          Err: failed("[windows] no still of", key),
        }),
      );
  };

  const isFloating = (key: string) => tilePlace(key).fixed;

  /** Float the active window at its tile's size, or tile it again: the one active at its turn. */
  const toggleFloating = () =>
    actions.run(() => {
      const key = strip.active;
      if (key === undefined || strip.parked.includes(key) || strip.overview) {
        return;
      }
      const box = boxes.get(key);
      afloat.choose(key, !isFloatKey(key), box === undefined ? undefined : { width: box.width, height: box.height });
      focus(key);
    });

  let stripElement = $state<HTMLElement>();
  // Where a screen's last workspace ends, down from its room's top.
  const bottomOf = (screen: string) =>
    Math.max(roomOf(screen).height, ...[...rowsOn(screen).values()].map((row) => row.y + row.height));
  const bottom = $derived(bottomOf(here));
  const parkedBoxes = $derived.by(() => {
    if (!overview) {
      return new Map<string, Box>();
    }
    const parkedAt = parked.flatMap((key): [string, Size][] => {
      const page = (pages.current ?? []).find((each) => keyOf(each) === key);
      if (page === undefined && !exists(key)) {
        return [];
      }
      const fallback = isFloatKey(key) ? afloat.box(key) : undefined;
      return [
        [key, strip.parkedSizes.get(key) ?? fallback ?? { width: (viewWidth - gap) * width, height: viewHeight }],
      ];
    });
    const own = workspaces.filter((each) => each.screen === here);
    const row = parkedRow(new Map(parkedAt), { strip: widest(own, sizes), height: bottom, gap });
    return new Map([...row].map(([key, box]) => [key, { ...box, x: box.x + area.x, y: box.y + area.y }]));
  });
  const tilePlace = (key: string): Placed =>
    placementOf(key, { parked, boxes, parkedBoxes, isFloat: isFloatKey, floatBox: (each) => afloat.box(each) });
  const offsetsOf = (key: string): Offsets => ({
    scroll,
    by: dragging.drag?.key === key ? dragging.drag.by : { x: 0, y: 0 },
    pull: pull !== undefined && screenOfKey(key) === pull.screen ? pull.y : 0,
  });

  // Where a window is once it settles, in the page.
  let viewElement = $state<HTMLElement>();
  const boxOf = (key: string): Box | undefined => {
    if (key === covering) {
      return placeOf(screenOfKey(key)).box;
    }
    const corner = viewElement === undefined ? undefined : rectOf(viewElement);
    const { box, fixed } = tilePlace(key);
    return corner === undefined || box === undefined
      ? undefined
      : { ...box, x: corner.left + box.x - (fixed ? 0 : scroll), y: corner.top + box.y };
  };

  followConfinement(
    { list: () => list.current, focused: () => focused.current, boxOf, overview: () => overview },
    domicile,
  );

  // To the middle of the window, when the pointer is over another window and
  // would take focus back. A pointer over the bar stays where it is.
  const warpTo = (to: string) => {
    const box = overview ? undefined : boxOf(to);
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

  let asks = $state<ReturnType<typeof PageAsks>>();

  // The overview: every screen's strips, drawn smaller by one transform. The
  // windows keep their layout, so no client draws anew, and stay live. A layer
  // over each screen takes the pointer, and the one with the keyboard the keys.
  const layers = $state<Record<string, HTMLElement | null>>({});
  const layer = $derived(layers[here]);
  const viewOf = (screen: string): Size => {
    const { width, height } = roomOf(screen);
    return { width, height };
  };
  // What a screen's overview shows: its workspaces, and the parked row on the
  // screen with the keyboard. Measured from its room's corner, which boundsOf
  // always takes in.
  const boundsOn = (screen: string): Box => {
    const room = roomOf(screen);
    const local = boundsOf(
      [
        ...[...rowsOn(screen).values()].map((row) => ({ x: room.x, width: 0, height: row.height, y: room.y + row.y })),
        ...[...boxes].filter(([key]) => screenOfKey(key) === screen).map(([, box]) => box),
        ...(screen === here ? parkedBoxes.values() : []),
      ].map((box) => ({ ...box, x: box.x - room.x, y: box.y - room.y })),
    );
    return { ...local, x: local.x + room.x, y: local.y + room.y };
  };
  const bounds = $derived(boundsOn(here));
  // One zoom on every screen, so a window keeps its size dragged across, and
  // one transform draws them all: a <webview> moved in the document reloads.
  const zoom = $derived(Math.min(...names.map((name) => zoomFor(boundsOn(name), viewOf(name)))));
  // Each screen's own pan, kept while the screens stay.
  const cameras = new Map<string, Camera>();
  const cameraOf = (screen: string): Camera => {
    let found = cameras.get(screen);
    if (found === undefined) {
      found = new Camera(
        () => boundsOn(screen),
        () => viewOf(screen),
        () => zoom,
      );
      cameras.set(screen, found);
    }
    return found;
  };
  const camera = $derived(cameraOf(here));
  const lookOf = (screen: string): Look => {
    const look = cameraOf(screen);
    return { room: roomOf(screen), pan: look.pan, top: look.top, zoom };
  };
  // The strip is drawn through the lens of the screen with the keyboard.
  const lensAt = $derived(toPage(lookOf(here), { x: 0, y: 0, width: 0, height: 0 }));
  const lens = $derived(overview ? `translate(${lensAt.x}px, ${lensAt.y}px) scale(${zoom})` : "none");
  // How far another screen's tiles move in the strip so the lens shows them
  // as their own screen's camera looks: nothing on the screen with the keyboard.
  const liftOf = (screen: string): { x: number; y: number } =>
    !overview || screen === here ? { x: 0, y: 0 } : lift(lookOf(screen), lookOf(here));
  const lifts = $derived(names.map(liftOf));
  // The parked row is on the screen with the keyboard.
  const screenDrawnOn = (key: string): string => (parked.includes(key) ? here : (screenOfKey(key) ?? here));
  // A screen's room in the strip's own pixels, as the lens draws them.
  const lensedRoom = (screen: string): Box => fromPage(lookOf(here), roomOf(screen));

  // Before the DOM takes the new boxes. Parked windows too: the first run is
  // at once, so all it reads is declared above. The lens too: the strip takes
  // a new lens at once, and every tile eases on the page from where it was
  // drawn. Not the strip's transform: rooms in it cut the tiles, and a room
  // zoomed between two lenses cuts nothing where it should (it uncovered a
  // tile on the next screen).
  $effect.pre(() => {
    void boxes;
    void scroll;
    void parkedBoxes;
    void covering;
    void pull;
    void lens;
    void lifts;
    untrack(() => settling.measure());
  });

  // Once per measurement, not on what the measurement reads: an effect before
  // this one in the same flush writes `columns`, and this would then run before
  // they are measured, and ease from where the last move began.
  $effect(() => {
    void settling.measured;
    untrack(() => {
      // The strip's own width, not a screen's: it spans every screen.
      const laid = stripElement?.offsetWidth ?? 0;
      settling.ease(stripElement === undefined || laid === 0 ? 1 : rectOf(stripElement).width / laid);
    });
  });

  // The overview opens looking at each screen's strip as it was, then keeps
  // the active window in view.
  let looking = false;
  $effect.pre(() => {
    const open = overview;
    const middles = names.map((name) => {
      const room = roomOf(name);
      const showing = name === here ? shown : strip.shownOn.get(name);
      return {
        name,
        x: room.x + (showing === undefined ? 0 : (strip.scrolls.get(showing) ?? 0)) + room.width / 2,
        y: room.y + (showing === undefined ? 0 : (rows.get(showing)?.y ?? 0)) + room.height / 2,
      };
    });
    const row = rows.get(shown);
    // With no active window, as on the empty last workspace, the shown row.
    const box =
      active === undefined
        ? row === undefined
          ? undefined
          : { x: area.x, y: area.y + row.y, width: viewWidth, height: row.height }
        : (boxes.get(active) ?? parkedBoxes.get(active));
    untrack(() => {
      if (open && !looking) {
        for (const { name, x, y } of middles) {
          cameraOf(name).center(x, y);
        }
      }
      looking = open;
      if (open && box !== undefined) {
        camera.lookAt(box);
      }
    });
  });

  $effect(() => {
    if (layer !== undefined && layer !== null) {
      untrack(refocus);
    }
  });

  /** Open the overview, or close it on the active window. */
  const toggleOverview = () => act(S.toggleOverview);

  /** Whether the overview is open. */
  const isOverview = (): boolean => overview;

  /** Open or close the overview. */
  const setOverview = (open: boolean) => act(S.setOverview, open);

  /**
   * Open the overview, or close it, `open` saying which or neither for
   * whichever it is not, as a gesture goes: it opens as far as the gesture
   * has, and stays open if it goes far or fast enough.
   */
  const followOverview = (open?: boolean): Follower | undefined => {
    const opening = open ?? !overview;
    if (opening === overview || settling.gesturing || settling.still) {
      return undefined;
    }
    settling.hold();
    // The flips once this gesture's own change applied: its take-back must not
    // undo a later open or close.
    let flips: number | undefined;
    actions.run(() => {
      commit(S.acted(strip, env, S.setOverview, opening));
      flips = overviewFlips;
    });
    let progress = 0;
    return {
      update: (now) => {
        progress = now;
        settling.seek(now);
      },
      end: (velocity, canceled) => {
        const lands = !canceled && landing(progress, velocity, { back: false, ahead: true }) === 1;
        void settling.finish(!lands).then(() => {
          // Taken back while the tiles still hold where they began, so
          // nothing eases from where the overview had them; the tiles let go
          // in the same turn, after the open this gesture queued.
          actions.run(() => {
            if (!lands && flips === overviewFlips) {
              commit(S.acted(strip, env, S.setOverview, !opening));
            }
            void tick().then(() => settling.stop());
          });
        });
      },
    };
  };

  // At once, not in an effect: the shell's own effects run first and may act.
  onDestroy(
    useWindowManager().attach({
      openOwn,
      reopenClosed,
      refocus,
      move,
      focusScreen,
      moveToScreen,
      focusedScreen,
      coveredScreen,
      listWorkspaces,
      focusWorkspace,
      followWorkspace,
      chooseAgentWorkspace,
      moveToWorkspace,
      go,
      carry,
      join,
      moveWindowOrToWorkspace,
      close,
      closeWindow,
      moveToEdge,
      consumeOrExpel,
      consume,
      expel,
      moveColumn,
      moveWindow,
      stackOrUnstack,
      pullIntoStack,
      unstack,
      focusTab,
      focusNthTab,
      newTab,
      moveTab,
      maximize,
      toggleFullscreen,
      cycleWidth,
      center,
      park,
      unload,
      show,
      listing,
      recent,
      previewOf: (key) => presence.stillFor(key),
      toggleFloating,
      toggleOverview,
      isOverview,
      inTurn: (step: () => void) => actions.run(step),
      setOverview,
      followOverview,
      saveSession: () => session.save(),
    }),
  );

  // The screen the pointer was last over in the overview.
  let pointed = $state("");
  const pointedScreen = $derived(names.includes(pointed) ? pointed : here);
  // Where a point on screen is in the boxes' coordinates; in the overview, as
  // the camera of the screen under it looks.
  const pointIn = (event: MouseEvent) => {
    const at = pointerAt(event);
    if (!overview) {
      const { x, y } = viewElement === undefined ? at : offsetIn(rectOf(viewElement), at);
      return { x: x + scroll, y };
    }
    pointed = screenAt(at.x, at.y);
    // A room is in the page's pixels, which are the desk's.
    return fromRoom(lookOf(pointed), offsetIn(deskRect(roomOf(pointed)), at));
  };

  // Floating windows are over the others.
  const keyAt = (event: MouseEvent) =>
    Object.entries(settling.tiles)
      .filter(([, tile]) => tile !== null && contains(rectOf(tile), pointerAt(event)))
      .map(([key]) => key)
      .sort((one, other) => Number(boxes.has(one)) - Number(boxes.has(other)))[0];

  const targetAt = (key: string, at: { x: number; y: number }): Target | undefined => {
    const onto = overview ? pointedScreen : screenAt(at.x - scroll, at.y);
    const into = workspaces.find(({ id }) => id === rowAt(rowsOn(onto), at.y - roomOf(onto).y));
    return overview && onto === here && at.y - area.y > bottom + ROW_GAP / 2
      ? "park"
      : into?.columns.length === 0
        ? into.id
        : dropAt(into?.columns ?? [], boxes, key, at);
  };

  // The screen whose room holds a point on the page, else the one with the keyboard.
  const screenAt = (x: number, y: number): string =>
    screens.find(({ room }) => x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height)
      ?.name ?? here;

  const drop = (key: string, where: Target, landed: () => void) => {
    void rearrange(S.dropped, key, where).then(landed);
  };

  // Meta and the left button drag a window outside the overview too, and drop
  // it as the overview does. While Meta is held, no window takes the pointer
  // (`grabbing` in the style), so the press reaches the shell over a browser
  // window too, whose page would otherwise get it.
  const meta = new MetaKey(domicile.keyboard);

  const dragging = new Dragging(
    {
      overview: () => overview,
      zoom: () => zoom,
      pointIn,
      keyAt,
      isFloating,
      isPlaced: (key) => boxes.has(key) || parkedBoxes.has(key),
      targetAt,
      drop,
      activate: (key) => quietly(S.activate, key),
      focus,
      bring: (key) => act(S.bring, key),
      leave: (event) => {
        const y = pointIn(event).y - roomOf(pointedScreen).y;
        const id = rowAt(rowsOn(pointedScreen), y);
        if (id !== undefined && y < bottomOf(pointedScreen)) {
          warping(S.showWorkspace, id);
        }
        toggleOverview();
      },
      capture: (pointerId) => {
        viewElement?.setPointerCapture(pointerId);
        return viewElement !== undefined;
      },
    },
    afloat,
  );

  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    const at = pointerAt(event);
    cameraOf(screenAt(at.x, at.y)).wheel(event);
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
      setOverview(false);
    } else if (direction !== undefined) {
      // Decided at its turn, from the strip the moves before it leave.
      actions.run(() => {
        if ((direction === "up" || direction === "down") && neighbor(columns, active, direction) === undefined) {
          focusWorkspace(direction);
        } else {
          move(direction);
        }
      });
    } else {
      return;
    }
    event.preventDefault();
  };

  const uid = $props.id();
  // What a screen reader says as the arrows move the overview's choice.
  const spoken = $derived.by(() => {
    if (!overview) {
      return "";
    }
    const onHere = workspaces.filter((each) => each.screen === here);
    const where = `workspace ${onHere.findIndex((each) => each.id === shown) + 1} of ${onHere.length}`;
    return active === undefined ? where : `${tabOf(active).title}, ${where}`;
  });

  const mark = $derived.by(() => {
    const unlifted = markUnlifted();
    if (unlifted === undefined) {
      return undefined;
    }
    const lift = liftOf(pointedScreen);
    return { ...unlifted, x: unlifted.x + lift.x, y: unlifted.y + lift.y };
  });
  const markUnlifted = () => {
    const { dropping } = dragging;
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
  };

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
    const sleeping = session.asleep.find((each) => each.key === key);
    if (sleeping !== undefined) {
      return { title: sleeping.title || sleeping.url, icon: iconOf(sleeping.isApp ? sleeping.appId : "browser") };
    }
    const drawn = own.find((each) => each.key === key);
    if (drawn !== undefined) {
      return { title: drawn.title, icon: iconOf(drawn.kind) };
    }
    const waiting = session.starting.find((each) => each.key === key);
    return { title: waiting?.title ?? key, icon: waiting === undefined ? undefined : iconOf(waiting.desktopId) };
  };

  // The room that cuts a tile: its screen's, as the lens draws it in the
  // overview. None while it is dragged, so it can cross to another screen.
  const roomFor = (key: string): Box | undefined =>
    key === covering || dragging.drag?.key === key
      ? undefined
      : overview
        ? lensedRoom(screenDrawnOn(key))
        : roomOf(screenOfKey(key));
  // Where a window is drawn on the page, as its tile and the strip's lens place
  // it, or undefined where none of it shows: past its screen's room, on a
  // workspace not shown, behind its stack's front tab, or parked outside the
  // overview.
  const shownBox = (key: string): Box | undefined => {
    if (key === covering) {
      return coverBox;
    }
    const { box, fixed } = tilePlace(key);
    if (box === undefined || behind.has(key) || (fixed && !overview && !floatInView(key))) {
      return undefined;
    }
    const drawn = drawnBox(box, fixed, offsetsOf(key));
    if (overview) {
      return toPage(lookOf(screenDrawnOn(key)), drawn);
    }
    return dragging.drag?.key === key || overlaps(drawn, roomOf(screenOfKey(key))) ? drawn : undefined;
  };
  const coverBox = $derived(covering === undefined ? undefined : placeOf(screenOfKey(covering)).box);

  // What `frameTrace` records each frame while it runs: read outside any effect.
  const traceSample = (): FrameSample => ({
    state: {
      overview,
      zoom: overview ? zoom : 1,
      here,
      shown,
      scroll,
      active: active ?? null,
      focused: focused.current ?? null,
      covering: covering ?? null,
      drag: dragging.drag?.key ?? null,
      gesturing: settling.gesturing,
      still: settling.still,
      waiting: actions.busy,
    },
    screens: Object.fromEntries(names.map((name) => [name, quad(roomOf(name))])),
    tiles: tileSamples(settling.tiles, { rect: rectOf, target: shownBox, screen: screenDrawnOn }),
  });
  $effect(() => {
    frameTrace.sample(traceSample);
    return () => frameTrace.sample(undefined);
  });
  // Each size a native window's client commits: a client that keeps resizing shows here.
  const clientSizes = new Map<string, string>();
  $effect(() => {
    for (const { appId, width, height } of apps) {
      const said = `${width ?? ""}x${height ?? ""}`;
      if (clientSizes.get(appId) !== said) {
        clientSizes.set(appId, said);
        frameTrace.event("client-size", { key: appId, width: width ?? null, height: height ?? null });
      }
    }
  });

  // Whether a window's tile moves or changes size: its view then shows the
  // page or client as it is, and the shell never waits for it to draw.
  const isMoving = (key: string): boolean =>
    settling.moving(key) || dragging.drag?.key === key || dragging.sizing === key;
  const motionOf = (key: string): Motion => presence.motionOf(key, pageOf(key));

  const NOWHERE: Box = { x: 0, y: 0, width: 0, height: 0 };
  const translateOf = (key: string, box: Box | undefined, fixed = false) => {
    const at = drawnBox(box ?? NOWHERE, fixed, offsetsOf(key));
    const lift = liftOf(screenDrawnOn(key));
    return `${at.x + lift.x}px ${at.y + lift.y}px`;
  };
  // What every window's tile shows of its place and state, so no kind of
  // window places its tile another way.
  const tileOf = (key: string) => {
    const { box, fixed } = tilePlace(key);
    return {
      box,
      floating: isFloatKey(key),
      hidden: box === undefined || behind.has(key),
      covering: key === covering,
      active: key === active,
      dragged: key === dragging.drag?.key,
      translate: translateOf(key, box, fixed),
    };
  };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (a Meta-drag of a window; key bindings move windows by keyboard) -->
<div
  class="view"
  bind:this={viewElement}
  style:--cover-x="{coverBox?.x ?? 0}px"
  style:--cover-y="{coverBox?.y ?? 0}px"
  style:--cover-width="{coverBox?.width ?? 0}px"
  style:--cover-height="{coverBox?.height ?? 0}px"
  style:--tile-radius={framed ? undefined : "0"}
  style:--tile-ring={framed ? undefined : "none"}
  onpointerdowncapture={dragging.metaPress}
  onpointermove={(event) => !overview && dragging.move(event)}
  onpointerup={dragging.metaRelease}
  oncontextmenu={(event) => meta.held && event.preventDefault()}
  onpointercancel={dragging.metaCancel}
>
  <!-- Two append-only lists, so no element ever moves in the document: a
       moved <webview> reconnects, and its page shows in one view at a time. -->
  <div
    class="strip"
    class:grabbing={meta.held && !overview}
    bind:this={stripElement}
    style:transform={lens}
    style:--zoom={overview ? zoom : 1}
  >
    {#each apps as window (window.appId)}
      {@const popups = popupsOf(list.current, window.appId)}
      <Room room={roomFor(window.appId)}>
        <Tile
          {...tileOf(window.appId)}
          native
          menu={popups.some((popup) => popup.window.grab)}
          bind:element={settling.tiles[window.appId]}
          bind:stillImage={settling.stillImages[window.appId]}
          still={settling.stills.get(window.appId)}
        >
          <div class="contents">
            <app
              app-id={window.appId}
              style:cursor={window.cursorImage ?? window.cursor}
              {@attach marksMotion(() => motionOf(window.appId))}
            ></app>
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
              {@attach marksMotion(() => motionOf(window.appId))}
            ></app>
          {/each}
        </Tile>
      </Room>
    {/each}
    {#each pages.current ?? [] as page (page.id)}
      {@const key = keyOf(page)}
      {@const tile = tileOf(key)}
      {@const drawn = isDrawn(page)}
      <Room room={roomFor(key)}>
        <Tile
          {...tile}
          bind:element={settling.tiles[key]}
          bind:stillImage={settling.stillImages[key]}
          still={settling.stills.get(key) ?? presence.stillOf(page)}
        >
          <BrowserWindow
            bind:this={frames[key]}
            window={page}
            {drawn}
            motion={motionOf(key)}
            active={key === active}
            fullscreen={strip.fullscreen.includes(key)}
            onfullscreen={(on) => act(S.setFullscreen, key, on)}
            onfavicon={(url) => favicons.set(key, url)}
            onnewtab={() => newTab(key)}
            onreopen={reopenClosed}
            findTab={(url) => tabShowing(openPages, url, openPageOf(page))}
            onswitch={(to) => {
              focus(to);
              if (page.url === "" || page.url === "about:blank") {
                closeKey(key);
              }
            }}
            onfocus={() => {
              quietly(S.activate, key);
              windows.focusShell();
            }}
            onfocusrequest={() => focus(key)}
            onmenu={(entries, at, onclose) => asks?.openMenu(entries, at, onclose) ?? (() => {})}
            onfiles={(request) => asks?.askFiles(request)}
            onunload={unloads ? () => unload(key) : undefined}
          />
          {#if page.isDiscarded && !drawn}
            <div class="asleep" data-domicile-private={page.isPrivate ? "" : undefined}>
              <Sleeper {page} onwake={() => focus(key)} />
            </div>
          {/if}
        </Tile>
      </Room>
    {/each}
    {#each session.asleep as page (page.key)}
      <Room room={roomFor(page.key)}>
        <Tile {...tileOf(page.key)} bind:element={settling.tiles[page.key]}>
          <Sleeper {page} onwake={() => focus(page.key)} />
        </Tile>
      </Room>
    {/each}
    {#each session.starting as window (window.key)}
      <Room room={roomFor(window.key)}>
        <Tile {...tileOf(window.key)} bind:element={settling.tiles[window.key]}>
          <Sleeper page={{ url: window.desktopId, title: window.title }} onwake={() => focus(window.key)} />
        </Tile>
      </Room>
    {/each}
    {#each own as window (window.key)}
      <Room room={roomFor(window.key)}>
        <Tile {...tileOf(window.key)} own bind:element={settling.tiles[window.key]}>
          {@render drawOwn?.(window, {
            // The overview has the keyboard until it closes on a window.
            active: window.key === active && !overview,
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
        </Tile>
      </Room>
    {/each}
    {#each tabStrips as { stack, box } (stack.tabs[0])}
      <Room room={roomFor(stack.front)}>
        <TabStrip
          {stack}
          {box}
          hidden={false}
          {active}
          least={tabWidth}
          gap={sizes.tabs?.gap ?? 0}
          bind:element={settling.tiles[`tabs:${stack.tabs[0]}`]}
          translate={translateOf(stack.front, box)}
          {tabOf}
          isPrivate={isPrivateKey}
          onfocus={focus}
          onclose={closeKey}
        />
      </Room>
    {/each}
    {#if overview}
      {#each workspaces.filter(isEmpty) as { id, screen } (id)}
        {@const row = rows.get(id)}
        {@const room = roomOf(screen)}
        {@const lift = liftOf(screen)}
        <Room room={lensedRoom(screen)}>
          <div
            class="empty"
            class:shown={id === (screen === here ? shown : strip.shownOn.get(screen))}
            bind:this={settling.riders[`empty:${id}`]}
            style:translate="{room.x - scroll + lift.x}px {room.y + (row?.y ?? 0) + lift.y}px"
            style:width="{room.width}px"
            style:height="{row?.height ?? 0}px"
          ></div>
        </Room>
      {/each}
    {/if}
    {#if (overview || dragging.drag !== undefined) && mark !== undefined}
      <div
        class="mark"
        class:into={typeof dragging.dropping === "object" && dragging.dropping.side === "into"}
        style:translate="{mark.x - scroll}px {mark.y}px"
        style:width="{mark.width}px"
        style:height="{mark.height}px"
      ></div>
    {/if}
  </div>
  {#if overview}
    {#each screens as { name, room } (name)}
      <div
        class="layer"
        role="dialog"
        aria-label="Overview"
        aria-describedby="{uid}-keys"
        tabindex="-1"
        data-screen={name}
        bind:this={layers[name]}
        style:left="{room.x}px"
        style:top="{room.y}px"
        style:width="{room.width}px"
        style:height="{room.height}px"
        onpointerdown={dragging.press}
        onpointermove={dragging.move}
        onpointerup={dragging.release}
        onpointercancel={() => dragging.cancel()}
        onwheel={wheel}
        onkeydown={keydown}
      >
        {#if name === here}
          <p class="visually-hidden" aria-live="polite">{spoken}</p>
        {/if}
      </div>
    {/each}
    <p id="{uid}-keys" class="visually-hidden">Arrow keys choose a window. Enter or Escape opens it.</p>
  {/if}
</div>

<PageAsks bind:this={asks} screen={here} box={placeOf(here).box} {refocus} />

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
  .view {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .layer {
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
    /* From the strip's corner, inside its screen's room. */
    top: calc(-1 * var(--room-y, 0px));
    left: calc(-1 * var(--room-x, 0px));
    border: calc(1px / var(--zoom, 1)) solid var(--ui-border-normal);
    border-radius: 8px;
    box-sizing: border-box;
  }

  .empty.shown {
    border: calc(2px / var(--zoom, 1)) solid var(--ui-accent-normal);
  }

  .mark {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 2;
    border-radius: 4px;
    background: var(--palette-green);
  }

  /* Over the window the dragged one joins as a tab. */
  .mark.into {
    opacity: 0.35;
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

  .asleep {
    position: absolute;
    inset: 0;
  }

  app {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
