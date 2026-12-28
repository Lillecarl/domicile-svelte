<!--
  What each open window shows, by kind: a client window and its popups, a
  page, a page or program of the last session still to open, and a window the
  shell draws itself. The layout places each through `tile`, which wraps what
  it is given.

  Append-only lists, so no element ever moves in the document: a moved
  <webview> reconnects, and its page shows in one view at a time.
-->
<script lang="ts" module>
  import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";

  /** A window as the layout's `tile` wraps it. */
  export type Drawn =
    | { kind: "native"; key: string; menu: boolean }
    | { kind: "page"; key: string; page: Page }
    | { kind: "sleeper" | "starting" | "own"; key: string };

  /** What a page's drawing asks of the layout. */
  export type PageActions = {
    /** The user chose it, as a tap on it or a switch to its tab: it shows, with the keyboard. */
    focus: (key: string) => void;
    /** Its page asks for the keyboard; the layout decides. */
    request: (key: string) => void;
    /** It was clicked or took the keyboard: make it the active window, moving no keyboard. */
    activate: (key: string) => void;
    isFullscreen: (key: string) => boolean;
    setFullscreen: (key: string, on: boolean) => void;
    newTab: (key: string) => void;
    reopen: () => void;
    /** Park it and free its memory; undefined where pages are not let go. */
    unload: ((key: string) => void) | undefined;
  };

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
  import { marksMotion, type Motion } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";
  import { BrowserWindow } from "@domicile-svelte/browser";
  import { tabShowing } from "@domicile-svelte/browser/visits";

  import type PageAsks from "./PageAsks.svelte";
  import { popupsOf } from "./popups";
  import Sleeper from "./Sleeper.svelte";
  import type { OwnWindow, Sleepers, WindowHost } from "./window-host.svelte";

  const {
    host,
    sleepers,
    active,
    overview,
    tile,
    drawOwn,
    motionOf,
    isDrawn,
    asks,
    on,
  }: {
    host: WindowHost;
    sleepers: Sleepers;
    /** The window with the keyboard, as the layout has it. */
    active: string | undefined;
    /** The layout's overview has the keyboard until it closes on a window. */
    overview: boolean;
    tile: Snippet<[Drawn, Snippet]>;
    drawOwn?: Snippet<[OwnWindow, OwnWindowHooks]> | undefined;
    motionOf: (key: string) => Motion;
    isDrawn: (page: Page) => boolean;
    asks: () => ReturnType<typeof PageAsks> | undefined;
    on: PageActions;
  } = $props();
</script>

{#each host.apps as window (window.appId)}
  {const popups = $derived(popupsOf(host.list, window.appId))}
  {#snippet contents()}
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
  {/snippet}
  {@render tile({ kind: "native", key: window.appId, menu: popups.some((popup) => popup.window.grab) }, contents)}
{/each}
{#each host.pages ?? [] as page (page.id)}
  {const key = $derived(host.keyOf(page))}
  {const drawn = $derived(isDrawn(page))}
  {#snippet contents()}
    <BrowserWindow
      bind:this={() => host.frameOf(key), (frame) => host.setFrame(key, frame)}
      window={page}
      {drawn}
      motion={motionOf(key)}
      active={key === active}
      fullscreen={on.isFullscreen(key)}
      onfullscreen={(fullscreen) => on.setFullscreen(key, fullscreen)}
      onfavicon={(url) => host.favicons.set(key, url)}
      onnewtab={() => on.newTab(key)}
      onreopen={on.reopen}
      findTab={(url) => tabShowing(host.openPages, url, host.openPageOf(page))}
      onswitch={(to) => {
        on.focus(to);
        if (page.url === "" || page.url === "about:blank") {
          host.close(key);
        }
      }}
      onfocus={() => {
        on.activate(key);
        host.pageFocused();
      }}
      onfocusrequest={() => on.request(key)}
      onmenu={(entries, at, onclose) => asks()?.openMenu(entries, at, onclose) ?? (() => {})}
      onfiles={(request) => asks()?.askFiles(request)}
      onunload={on.unload === undefined ? undefined : () => on.unload?.(key)}
    />
    {#if page.isDiscarded && !drawn}
      <div class="asleep" data-domicile-private={page.isPrivate ? "" : undefined}>
        <Sleeper {page} onwake={() => on.focus(key)} />
      </div>
    {/if}
  {/snippet}
  {@render tile({ kind: "page", key, page }, contents)}
{/each}
{#each sleepers.asleep as page (page.key)}
  {#snippet contents()}
    <Sleeper {page} onwake={() => on.focus(page.key)} />
  {/snippet}
  {@render tile({ kind: "sleeper", key: page.key }, contents)}
{/each}
{#each sleepers.starting as window (window.key)}
  {#snippet contents()}
    <Sleeper page={{ url: window.desktopId, title: window.title }} onwake={() => on.focus(window.key)} />
  {/snippet}
  {@render tile({ kind: "starting", key: window.key }, contents)}
{/each}
{#each host.own as window (window.key)}
  {#snippet contents()}
    {@render drawOwn?.(window, {
      active: window.key === active && !overview,
      ontitle: (title) => host.retitleOwn(window.key, title),
      onclose: () => host.close(window.key),
      onfocus: () => {
        if (active !== window.key) {
          on.focus(window.key);
        }
      },
    })}
  {/snippet}
  {@render tile({ kind: "own", key: window.key }, contents)}
{/each}

<style>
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
