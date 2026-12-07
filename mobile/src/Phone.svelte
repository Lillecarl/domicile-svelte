<script lang="ts">
  import type { Gesture, GestureEdge } from "@domicile-desktop/sdk/desktop/gestures";
  import { watchShellOptions } from "@domicile-desktop/sdk/options";
  import Battery from "@domicile-svelte/bar-battery";
  import LockBattery from "@domicile-svelte/bar-battery/lock";
  import Network from "@domicile-svelte/bar-network";
  import Bluetooth from "@domicile-svelte/bar-bluetooth";
  import { unread as unreadOf } from "@domicile-svelte/bar-notifications/toasting";
  import Volume from "@domicile-svelte/bar-volume";
  import { installedSource, Launcher } from "@domicile-svelte/launcher";
  import { Lock } from "@domicile-svelte/lock";
  import { ScreenKeyboard } from "@domicile-svelte/screen-keyboard";
  import { now, useDomicile, watch } from "@domicile-svelte/svelte";
  import { DeskTheme, paint } from "@domicile-svelte/theme";
  import {
    Bookmarks,
    focusNewWindows,
    provideBookmarks,
    providePageBar,
    provideSearch,
    Scrolling,
  } from "@domicile-svelte/windows";
  import { untrack } from "svelte";
  import { innerHeight, innerWidth } from "svelte/reactivity/window";

  import { options } from "./options";
  import Shade from "./Shade.svelte";

  const domicile = useDomicile();
  $effect(() => focusNewWindows(domicile.windows));

  const deskTheme = new DeskTheme();
  $effect(() => paint(document.documentElement, deskTheme.theme));
  $effect(() => {
    const { variant } = deskTheme.theme;
    untrack(() => {
      if (domicile.theme.current !== variant) domicile.theme.set(variant);
    });
  });
  // This shell draws no wipe, so windows turn at once.
  $effect(() =>
    domicile.theme.on("change", () => {
      const turned = domicile.theme.current;
      if (turned !== undefined) domicile.theme.captured(turned);
    }),
  );

  providePageBar();
  const search = provideSearch();
  provideBookmarks(new Bookmarks(domicile.files, domicile.session));
  $effect(() =>
    watchShellOptions(domicile, options, (values) => {
      deskTheme.configured = values.theme;
      search.engine = values.search;
      statusHeight = values.statusHeight;
      cornerInset = values.cornerInset;
    }),
  );

  let statusHeight = $state(options.statusHeight.default);
  let cornerInset = $state(options.cornerInset.default);
  let layout = $state<ReturnType<typeof Scrolling>>();
  let keyboardHeight = $state(0);

  // A phone has one screen; the first display is it.
  const displays = watch(domicile.displays, "change", () => domicile.displays.list);
  const screen = $derived.by(() => {
    const display = displays.current?.[0];
    const width = innerWidth.current ?? 0;
    const height = innerHeight.current ?? 0;
    return display === undefined
      ? { name: "screen", x: 0, y: 0, width, height }
      : { name: display.name, x: display.x, y: display.y, width: display.width, height: display.height };
  });
  const NAV_HEIGHT = 44;
  // The app takes the screen between the status bar and the navigation bar,
  // and the keyboard over it while shown.
  const places = $derived.by(() => {
    const { name, x, y, width, height } = screen;
    const bottom = NAV_HEIGHT + keyboardHeight;
    return [
      {
        name,
        box: { x, y, width, height },
        room: { x, y: y + statusHeight, width, height: Math.max(0, height - statusHeight - bottom) },
      },
    ];
  });

  const apps = installedSource(domicile);
  let isLauncherOpen = $state(false);
  const openApps = () => {
    apps.reload().catch((error: unknown) => console.error("[launcher] apps:", error));
    isLauncherOpen = true;
  };
  const closeLauncher = () => {
    if (isLauncherOpen) {
      isLauncherOpen = false;
      layout?.refocus();
    }
  };

  // The notification center: how far down, and whether a finger holds it.
  let pull = $state(0);
  let pulling = $state(false);
  // Its height, for a finger's pixels.
  const SHADE_PULL = 400;
  const openShade = () => {
    pull = 1;
  };
  const closeShade = () => {
    pull = 0;
    layout?.refocus();
  };

  let keyboard = $state<ReturnType<typeof ScreenKeyboard>>();
  // Back closes what is over the app first, as Android's does.
  const back = () => {
    if (pull > 0) {
      closeShade();
    } else if (isLauncherOpen) {
      closeLauncher();
    } else if (layout?.isOverview() === true) {
      layout.setOverview(false);
    } else if (keyboardHeight > 0) {
      keyboard?.hide();
    } else {
      domicile.keyboard
        .tapOnScreen("XF86Back")
        .then((result) => result.match({ Ok: () => undefined, Err: (error) => console.error("[phone] back", error) }))
        .catch((error: unknown) => console.error("[phone] back", error));
    }
  };
  const home = () => {
    closeShade();
    layout?.setOverview(false);
    openApps();
  };
  const recents = () => {
    closeShade();
    closeLauncher();
    layout?.toggleOverview();
  };

  // A finger in from an edge: the sides step between apps, the bottom goes
  // home, and the top pulls the notification center down with it.
  const EDGES: Record<GestureEdge, () => void> = {
    left: () => layout?.move("left"),
    right: () => layout?.move("right"),
    bottom: home,
    top: () => undefined,
  };
  const pullWith = (gesture: Gesture) => {
    if (gesture.phase === "begin") {
      pulling = true;
    } else if (gesture.phase === "update") {
      pull = Math.min(1, Math.max(0, pull + gesture.dy / SHADE_PULL));
    } else {
      pulling = false;
      pull = !gesture.canceled && pull > 0.3 ? 1 : 0;
    }
  };
  $effect(() => {
    const grabbed = (Object.keys(EDGES) as GestureEdge[]).flatMap((edge) => {
      try {
        domicile.gestures.grab(`edge:${edge}`);
        return [edge];
      } catch (error) {
        console.error("[phone] grabbing edge", edge, error);
        return [];
      }
    });
    const unlisten = domicile.gestures.on("gesture", (gesture: Gesture) => {
      if (gesture.kind !== "edge" || gesture.edge === undefined) {
        return;
      }
      if (gesture.edge === "top") {
        pullWith(gesture);
      } else if (gesture.phase === "end" && !gesture.canceled) {
        EDGES[gesture.edge]();
      }
    });
    return () => {
      unlisten();
      for (const edge of grabbed) {
        domicile.gestures.ungrab(`edge:${edge}`);
      }
    };
  });

  const clock = now(10_000);
  const listed = watch(domicile.notifications, "change", () => domicile.notifications.list);
  // Everything kept is unread until the notification center has shown it.
  let seen = $state(0);
  $effect(() => {
    if (pull === 1) {
      seen = Math.max(0, ...(listed.current ?? []).map(({ time }) => time));
    }
  });
  const unread = $derived(unreadOf(listed.current ?? [], seen));

  const iconOf = (app: string) => (app === "browser" ? apps.icon("web-browser") : apps.appIcon(app));
</script>

<div class="phone">
  <!-- A press anywhere on it pulls the notification center down. -->
  <button
    class="status"
    type="button"
    aria-label="Open the notification center"
    style:height="{statusHeight}px"
    style:padding-inline="{cornerInset}px"
    onclick={openShade}
  >
    <span class="clock">{clock.current.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
    {#if unread > 0}<span class="unread" aria-label="{unread} notifications">{"\u{f009a}"} {unread}</span>{/if}
    <span class="icons"><Battery /></span>
  </button>

  <div class="windows">
    <Scrolling bind:this={layout} screens={places} width={1} presets={[1]} gap={0} {iconOf} />
  </div>

  {#if isLauncherOpen}
    <Launcher sources={[apps]} placeholder="Run an app" onclose={closeLauncher} />
  {/if}

  <div class="bottom">
    <ScreenKeyboard bind:this={keyboard} bind:height={keyboardHeight} />
    <!-- Presses take no focus, so a field keeps its keyboard. -->
    <nav class="nav" style:height="{NAV_HEIGHT}px">
      <button aria-label="Back" onpointerdown={(event) => event.preventDefault()} onclick={back}>◁</button>
      <button aria-label="Home" onpointerdown={(event) => event.preventDefault()} onclick={home}>○</button>
      <button aria-label="Recents" onpointerdown={(event) => event.preventDefault()} onclick={recents}>▢</button>
    </nav>
  </div>

  <Shade {pull} dragging={pulling} onclose={closeShade} onshow={(id) => void layout?.show(`browser:${id}`)}>
    {#snippet quick()}
      <Network onclose={() => layout?.refocus()} />
      <Bluetooth onclose={() => layout?.refocus()} />
      <Volume onclose={() => layout?.refocus()} />
      <Battery />
    {/snippet}
  </Shade>

  <Lock onunlock={() => layout?.refocus()}>
    <LockBattery />
  </Lock>
</div>

<style>
  .phone {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    user-select: none;
    background: var(--ui-global-normal-background);
    container-type: size;
    contain: layout;
  }

  .status {
    position: absolute;
    inset: 0 0 auto;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 8px;
    border: none;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: 13px;
  }

  .icons {
    margin-left: auto;
    display: flex;
  }

  .windows {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .bottom {
    position: absolute;
    inset: auto 0 0;
    z-index: 10;
  }

  .nav {
    display: flex;
    justify-content: space-around;
    align-items: center;
    background: var(--ui-global-dark-background);
  }

  .nav button {
    width: 72px;
    height: 100%;
    border: none;
    background: none;
    color: var(--ui-global-normal-foreground);
    font-size: 22px;
  }
</style>
