<!--
  One window at a time, filling the room, as on a phone: the shown window and
  the floats over it. Only the shell changes which window shows (single.ts):
  `show`, a new window the user opened, or the shown window closing, which
  shows nothing. A window that takes the keyboard while it is not shown gives
  it back, so a hidden window comes to the front only when the app in front
  asks for it.

  The shell acts on it through the WindowManager it provides (manager.ts),
  which this attaches to while mounted. It has none of the strip's actions.
-->
<script lang="ts">
  import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
  import { deskArea, failed, payOwed, rectOf, useDomicile, useTimers, watch } from "@domicile-svelte/svelte";
  import { onDestroy, type Snippet, untrack } from "svelte";

  import { followAppBounds } from "./app-bounds.svelte";
  import { columnOfWidth, type Box } from "./columns";
  import { followConfinement } from "./confinement.svelte";
  import { type FloatRule, openedFloating } from "./floating";
  import { Floats } from "./floats.svelte";
  import { type FrameSample, frameTrace, quad, tileSamples } from "./frame-trace";
  import { indexedStills } from "./kept-stills";
  import { LastSession } from "./last-session.svelte";
  import { payable } from "./layout";
  import { type Listed, useWindowManager } from "./manager";
  import PageAsks from "./PageAsks.svelte";
  import { Presence } from "./presence.svelte";
  import Room from "./Room.svelte";
  import type { ScreenPlace } from "./Scrolling.svelte";
  import { Serial } from "./serial";
  import * as S from "./single";
  import { Stills } from "./stills.svelte";
  import Tile from "./Tile.svelte";
  import { type OwnWindow, type Sleepers, WindowHost } from "./window-host.svelte";
  import { followWindowStates } from "./window-states.svelte";
  import Windows, { type Drawn, type OwnWindowHooks } from "./Windows.svelte";
  import { windowsOf, type Workspaces } from "./workspaces";

  const {
    letGoAfter = 5 * 60_000,
    covered = false,
    drawOwn,
    floatRules = [],
    screens = [],
  }: {
    /** Where windows go: the first screen. None: one the size of the window. */
    screens?: readonly ScreenPlace[];
    /** Client windows that open floating, besides dialogs. */
    floatRules?: readonly FloatRule[];
    /** Draws a window the shell opened with `openOwn`, by its kind. */
    drawOwn?: Snippet<[OwnWindow, OwnWindowHooks]>;
    /** How long a page is out of view before the engine may unload it, in milliseconds. */
    letGoAfter?: number;
    /** The shell draws over every window, as Home and Recents do: no window draws, and the keyboard is the shell's. */
    covered?: boolean;
  } = $props();

  const domicile = useDomicile();
  const timers = useTimers();
  const { extensions, session: lock, windows } = domicile;
  const host: WindowHost = new WindowHost(domicile, timers, {
    sleepers: (): Sleepers => session,
    overview: (): boolean => false,
    focusOverview: (): void => undefined,
    isDrawn: (page: Page): boolean => presence.isDrawn(page),
    // This layout asks for no tabs.
    askLapsed: (): void => undefined,
  });
  const { keyOf, pageOf } = host;
  const apps = $derived(host.apps);

  // With no screens given, one the window's size.
  const place = $derived.by((): ScreenPlace => {
    const first = screens[0];
    if (first !== undefined) {
      return first;
    }
    const { width, height } = deskArea();
    const box = { x: 0, y: 0, width, height };
    return { name: "page", box, room: box };
  });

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
      return page === undefined ? decided.get(key) === true : host.asksSize(page);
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
    roomOf: () => place.room,
    placeOf: () => ({ room: place.room, y: 0 }),
  });
  const isFloatKey = (key: string): boolean => afloat.isFloating(key);
  // Closed windows' float state goes with them.
  $effect(() => {
    afloat.keepOnly(host.clientKeys());
  });

  const env = $derived.by((): S.Env => {
    const { open, origins, pages, echoes } = host.facts(isFloatKey);
    return {
      open,
      origins,
      pages,
      echoes,
      natives: new Map(
        apps.map((window): [string, S.Native] => [
          window.appId,
          {
            app: window.desktopId,
            alreadyOpen: window.alreadyOpen === true,
            pid: window.pid,
            pidfdInode: window.pidfdInode,
          },
        ]),
      ),
      covered,
    };
  });

  let single = $state.raw(S.initial());
  const commit = (next: S.Single) => {
    const was = untrack(() => single);
    if (next.shown !== was.shown) {
      frameTrace.event("single", { shown: next.shown ?? null });
    }
    single = next;
  };
  const now = () => performance.now();

  // The last session as one strip, in the order the windows were shown.
  // Declared before the first effect that reads the windows: one can run at once.
  const workspaces = $derived.by((): Workspaces => {
    const floating = new Set(env.open.floating);
    return [
      {
        id: 1,
        screen: place.name,
        columns: single.order.filter((key) => !floating.has(key)).map((key) => columnOfWidth([key], 1)),
        floating: single.order.filter((key) => floating.has(key)),
      },
    ];
  });
  const session: LastSession = new LastSession(
    {
      pages: () => host.pages,
      apps: () => apps,
      keyOf,
      workspaces: () => workspaces,
      shown: () => 1,
      shownOn: () => new Map([[place.name, 1]]),
      columns: () => workspaces[0]?.columns ?? [],
      parked: () => [],
      active: () => single.shown,
      overview: () => false,
      firstScreen: () => place.name,
      isNew: (key) => S.isNew(single, key),
      restore: (all, _show, parked) => act(S.restored, [...all.flatMap(windowsOf), ...parked]),
      rename: (from, to) => {
        retagged(S.renamed, from, to);
        afloat.rename(from, to);
      },
      focus: (key) => act(S.resumed, key),
      quiet: (key) => retagged(S.quieted, key),
    },
    domicile,
    timers,
  );

  // Every action, in the order it came. Declared before the effects that queue on it.
  const actions = new Serial(failed("[windows] action"));
  // Before the DOM update, so a window that opens is drawn in its place at
  // once. The desktop's focus report is input like a key, so it waits its
  // turn, and reads the report then, not now.
  $effect.pre(() => {
    const at = env;
    const key = host.focused;
    untrack(() => {
      commit(S.stepped(single, at, single.reported, now()));
      if (key !== single.reported) {
        actions.run(() => {
          const focused = host.focused;
          const next = S.stepped(single, env, focused, now());
          if (focused !== undefined && next.reported === focused && !S.isShowing(next, env, focused)) {
            frameTrace.event("stray-focus", { key: focused, shown: next.shown ?? null, covered });
          }
          commit(next);
        });
      }
    });
  });

  type Action<A extends unknown[]> = (single: S.Single, env: S.Env, ...args: A) => S.Single;
  // By export name: a minified build renames the functions themselves.
  const actionNames = new Map<unknown, string>(Object.entries(S).map(([name, value]) => [value, name]));
  const traced = (how: string, action: unknown, args: readonly unknown[]) =>
    frameTrace.event("act", { how, action: actionNames.get(action) ?? "?", args });
  const act = <A extends unknown[]>(action: Action<A>, ...args: A) =>
    actions.run(() => {
      traced("act", action, args);
      commit(S.acted(single, env, now(), action, ...args));
    });
  // A window's identity, which belongs with the desktop's input, not the
  // actions: the next input fold must see a renamed key already renamed.
  const retagged = <A extends unknown[]>(action: Action<A>, ...args: A) => {
    traced("retagged", action, args);
    commit(S.acted(single, env, now(), action, ...args));
  };

  // What the layout owes the desktop, once the DOM shows the state that owes it.
  payOwed(
    () => single,
    commit,
    (owed) => {
      for (const each of payable(owed)) {
        frameTrace.event("owed", { owed: each });
        host.perform(each);
      }
    },
  );

  // Where a window is when it shows, in page pixels. A tile that does not
  // show keeps that box, so a page keeps its size and draws nothing new when shown.
  const covering = $derived(
    single.shown !== undefined && single.fullscreen.includes(single.shown) ? single.shown : undefined,
  );
  const placeOfKey = (key: string): Box =>
    key === covering ? place.box : isFloatKey(key) ? afloat.box(key) : place.room;
  const isShowing = (key: string): boolean => S.isShowing(single, env, key);
  /** Where a window is drawn, or undefined where it is not. */
  const shownBox = (key: string): Box | undefined => (isShowing(key) ? placeOfKey(key) : undefined);

  const stills = new Stills((key) => host.previewOf(key), {
    store: indexedStills("domicile-stills"),
    idOf: (key) => session.idOf(key),
  });
  $effect(() => {
    const open = new Set([...host.clientKeys(), ...session.asleep.map(({ key }) => key)]);
    // Before the last session is back, its pages are not known yet: their kept stills stay.
    if (session.resumed) {
      untrack(() => void stills.prune(open));
    } else {
      untrack(() => stills.keepOnly(open));
    }
  });
  const presence = new Presence(
    {
      pages: () => host.pages,
      keyOf,
      inView: (key) => !isFloatKey(key) && isShowing(key),
      floatInView: isShowing,
      isFloating: isFloatKey,
      overview: () => false,
      covered: () => covered,
      after: () => letGoAfter,
      stills,
      moving: () => false,
      active: () => single.shown,
    },
    domicile,
    timers,
  );
  const { unloads } = presence;
  const motionOf = (key: string) => presence.motionOf(key, pageOf(key));

  // The bar shows, and keys run, the extensions of the profile of the page shown.
  const profile = $derived(single.shown === undefined ? undefined : pageOf(single.shown)?.profile);
  $effect(() => {
    if (profile !== undefined) {
      extensions.setProfile(profile);
    }
  });

  // A window's request for the keyboard (xdg-activation): from the shown window, or for another of the same app's.
  $effect(() => windows.on("focusrequest", (key) => act(S.requested, key)));

  followWindowStates(
    {
      apps: () => apps,
      pages: () => host.pages,
      keyOf,
      isFullscreen: (key) => single.fullscreen.includes(key),
      // Every window fills the room already.
      isMaximized: () => false,
      isParked: () => false,
      setFullscreen: (key, on) => act(S.setFullscreen, key, on),
      setMaximized: () => undefined,
      minimize: (key) => act(S.hide, key),
      // An app that asks to come back is heard as asking for the keyboard: only the shell shows a window.
      show: (key) => act(S.requested, key),
    },
    domicile,
  );
  // The lock screen covers every window, as the shell's own cover does, so
  // none draws until it goes. Not `!== false`: a page that does not know yet
  // would hide every window.
  const locked = watch(lock, "lockchange", () => lock.locked);
  followAppBounds(
    { apps: () => apps, shownBox: (appId) => (covered || locked.current === true ? undefined : shownBox(appId)) },
    domicile,
  );
  followConfinement(
    { list: () => host.list, focused: () => host.focused, boxOf: shownBox, overview: () => false },
    domicile,
  );

  /** Open a window the shell draws, of `kind`, at `start`; it shows once placed. One already open shows instead. */
  const openOwn = (kind: string, start = "", title = kind) => {
    const open = S.ownToReuse(host.own, kind, start);
    if (open === undefined) {
      act(S.want, host.addOwn(kind, start, title));
    } else {
      show(open);
    }
  };

  /** Give the keyboard back to the shown window, or to the shell when none shows. */
  const refocus = () => act(S.refocus);

  /** Show another window: left, the one shown before; right, the one shown longest ago. */
  const move = (direction: "left" | "right" | "up" | "down") => act(S.move, direction);

  /** Show `key` and give it the keyboard. */
  const show = (key: string) => act(S.show, key);

  /** Ask the shown window to close: the one shown at its turn. */
  const close = () =>
    actions.run(() => {
      if (single.shown !== undefined) {
        host.close(single.shown);
      }
    });

  /** Fill the whole screen with the shown window, or give it back the room. */
  const toggleFullscreen = () => act(S.toggleFullscreen);

  /** Free a page's memory until it shows again; the shown one stops showing first. */
  const unload = (asked?: string) =>
    actions.run(() => {
      const key = asked ?? single.shown;
      if (key === undefined || pageOf(key) === undefined || !unloads) {
        return;
      }
      act(S.hide, key);
      presence.letGo(key);
      host.discardLater(key, () => !isShowing(key));
    });

  /** Every open window, the one shown last first, as a phone's Recents lists them. */
  const recent = (): Listed[] =>
    S.recentFirst(
      host.entries().map((window) => ({ ...window, parked: false })),
      single,
    );

  let asks = $state<ReturnType<typeof PageAsks>>();

  // At once, not in an effect: the shell's own effects run first and may act.
  onDestroy(
    useWindowManager().attach({
      openOwn,
      refocus,
      move,
      close,
      closeWindow: host.close,
      toggleFullscreen,
      unload,
      show,
      shownWindow: () => single.shown,
      listing: recent,
      recent,
      previewOf: (key) => presence.stillFor(key),
      goTo: host.goTo,
      saveSession: () => session.save(),
      inTurn: (step: () => void) => actions.run(step),
    }),
  );

  const NOWHERE: Box = { x: 0, y: 0, width: 0, height: 0 };
  // What every window's tile shows of its place and state.
  const tileOf = (key: string) => {
    const box = placeOfKey(key);
    const leaving = !isShowing(key) && presence.isStilling(key);
    return {
      box,
      floating: isFloatKey(key),
      hidden: !isShowing(key) && !leaving,
      leaving,
      covering: key === covering,
      active: key === single.shown,
      translate: `${box.x}px ${box.y}px`,
    };
  };

  // Each tile's element, for the frame trace.
  const tiles: Record<string, HTMLElement | null> = $state({});
  const traceSample = (): FrameSample => ({
    state: {
      overview: false,
      zoom: 1,
      here: place.name,
      shown: single.shown ?? null,
      scroll: 0,
      active: single.shown ?? null,
      focused: host.focused ?? null,
      covering: covering ?? null,
      drag: null,
      gesturing: false,
      still: false,
      waiting: actions.busy,
    },
    screens: { [place.name]: quad(place.room) },
    tiles: tileSamples(tiles, { rect: rectOf, target: (key) => shownBox(key) ?? NOWHERE, screen: () => place.name }),
  });
  $effect(() => {
    frameTrace.sample(traceSample);
    return () => frameTrace.sample(undefined);
  });
</script>

<div class="view">
  {#snippet tile(drawn: Drawn, contents: Snippet)}
    <Room room={drawn.key === covering ? undefined : place.room}>
      <Tile
        {...tileOf(drawn.key)}
        native={drawn.kind === "native"}
        menu={drawn.kind === "native" && drawn.menu}
        own={drawn.kind === "own"}
        still={drawn.kind === "page" ? presence.stillOf(drawn.page) : undefined}
        bind:element={tiles[drawn.key]}
      >
        {@render contents()}
      </Tile>
    </Room>
  {/snippet}
  <Windows
    {host}
    sleepers={session}
    active={single.shown}
    overview={false}
    {tile}
    {drawOwn}
    {motionOf}
    isDrawn={(page) => presence.isDrawn(page)}
    asks={() => asks}
    on={{
      focus: show,
      request: (key) => act(S.requested, key),
      activate: (key) => act(S.tookKeyboard, key),
      isFullscreen: (key) => single.fullscreen.includes(key),
      setFullscreen: (key, on) => act(S.setFullscreen, key, on),
      // A phone's page opens no tabs beside it.
      newTab: () => undefined,
      reopen: () => undefined,
      unload: unloads ? (key) => unload(key) : undefined,
    }}
  />
</div>

<PageAsks bind:this={asks} screen={place.name} box={place.box} {refocus} />

<style>
  /* The page, from its corner. Only what is drawn on it takes the pointer. */
  .view {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    --tile-radius: 0;
    --tile-ring: none;
  }
</style>
