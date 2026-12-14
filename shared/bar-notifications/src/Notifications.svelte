<!--
  The bar's bell, the history it opens, and the toasts. The compositor keeps
  the history; a toast that goes leaves its notification there. None show
  while locked, and what arrives then is only in the history.
-->
<script lang="ts">
  import { DEFAULT_NOTIFICATION_ACTION, type Notification } from "@domicile-desktop/sdk/notification";
  import { BarItem } from "@domicile-svelte/bar";
  import { useDomicile, watch } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";
  import { mdBell, mdBellOff } from "@domicile-svelte/theme/glyphs";

  import { choosingToggled, grouped, hidden, initialBell, pausedAs, reported, shut, toggled } from "./bell";
  import Card from "./Card.svelte";
  import { byApp, type Grouping } from "./grouping";
  import { type Pause, pausedFor, pauseEnd, type PauseLength, readPause, writePause } from "./pause";
  import { keyOf, toastMs, unread } from "./toasting";

  const {
    quiet = false,
    onclose,
    onshow,
  }: {
    /**
     * A press on a notification's body, from the page in browser window `id`:
     * show that window, as a click on a desktop app's notification raises it.
     */
    onshow?: (id: string) => void;
    /** No toasts now; what arrives is in the history. */
    quiet?: boolean;
    /** The keyboard may have come to the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const { browser, notifications, session, windows } = useDomicile();
  const list = watch(notifications, "change", () => notifications.list);
  const locked = watch(session, "lockchange", () => session.locked !== false);

  const MOST = 5;
  const PAUSED = "notifications.paused";
  const SEEN = "notifications.seen";
  const GROUPING = "notifications.grouping";

  // A reloaded shell keeps the pause, the grouping and what was read.
  let bell = $state.raw(
    initialBell({
      pause: readPause(localStorage.getItem(PAUSED)),
      grouping: localStorage.getItem(GROUPING) === "app" ? "app" : "newest",
      seen: Number(localStorage.getItem(SEEN) ?? 0),
    }),
  );
  const { choosing, fromPrivate, grouping, open, pause, seen, up } = $derived(bell);
  const paused = $derived(pause !== undefined);

  $effect(() => {
    const report = {
      list: list.current,
      locked: locked.current,
      quiet,
      isPrivate: (id: string) => (browser.windows ?? []).some((window) => window.id === id && window.isPrivate),
    };
    bell = reported(
      untrack(() => bell),
      report,
    );
  });

  $effect(() => localStorage.setItem(SEEN, String(seen)));
  $effect(() => localStorage.setItem(GROUPING, grouping));
  $effect(() => {
    if (pause === undefined) {
      localStorage.removeItem(PAUSED);
    } else {
      localStorage.setItem(PAUSED, writePause(pause));
    }
  });

  const history = $derived((list.current ?? []).toReversed());
  const groups = $derived(byApp(history));
  const shown = $derived(history.filter((each) => up.includes(keyOf(each))).slice(0, MOST));
  const count = $derived(unread(list.current ?? [], seen));
  const label = $derived(
    ["Notifications", ...(count === 0 ? [] : [`${count} unread`]), ...(paused ? ["paused"] : [])].join(", "),
  );

  const hide = (key: string) => {
    bell = hidden(bell, key);
  };
  const close = () => {
    bell = shut(bell);
    onclose?.();
  };
  // After the keyboard went back, so the sender keeps it.
  const pressed = (notification: Notification, key: string) => {
    if (key === DEFAULT_NOTIFICATION_ACTION && notification.browserWindow !== undefined) {
      onshow?.(notification.browserWindow);
    }
  };
  /** Open the history, or close it. */
  export const toggle = () => {
    if (open) {
      close();
    } else {
      bell = toggled(bell);
    }
  };
  const group = (by: Grouping) => {
    bell = grouped(bell, by);
  };
  const setPause = (to: Pause | undefined) => {
    bell = pausedAs(bell, to);
  };
  const pauseFor = (length: PauseLength) => setPause({ until: pauseEnd(length, Date.now()) });
  const LENGTHS: readonly { length: PauseLength; label: string }[] = [
    { length: "hour", label: "For an hour" },
    { length: "morning", label: "Until 8 tomorrow" },
    { length: "resumed", label: "Until resumed" },
  ];

  // A pause ends by itself at its end, including one that ended while the
  // shell was not running.
  $effect(() => {
    const until = pause?.until;
    if (until === undefined) {
      return;
    }
    const timer = setTimeout(() => setPause(undefined), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  });

  let item = $state<HTMLElement>();
  let panel = $state<HTMLElement | null>();
  $effect(() => {
    if (panel === undefined || panel === null) {
      return;
    }
    const box = panel;
    windows.focusShell();
    box.focus();
    const outside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && !box.contains(target) && item?.contains(target) !== true) {
        close();
      }
    };
    // A press in a webview reaches this page only as its focus.
    const focused = (event: Event) => {
      if (event.target instanceof Element && event.target.localName === "webview") {
        close();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", focused);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", focused);
    };
  });
</script>

<span class="bell" bind:this={item}>
  <BarItem title={label} expanded={open} onclick={toggle}>
    <span role="img" aria-label={paused ? "Notifications, paused" : "Notifications"}>
      {paused ? mdBellOff : mdBell}
    </span>
    {#if count > 0}<span class="count">{count}</span>{/if}
  </BarItem>
</span>

{#if open}
  <div
    class="panel history"
    role="dialog"
    aria-label="Notifications"
    tabindex="-1"
    bind:this={panel}
    onkeydown={(event) => event.key === "Escape" && close()}
  >
    <header>
      <h2 class="title">Notifications</h2>
      <span class="grouping" role="group" aria-label="List">
        <button type="button" aria-pressed={grouping === "newest"} onclick={() => group("newest")}>Newest</button>
        <button type="button" aria-pressed={grouping === "app"} onclick={() => group("app")}>By app</button>
      </span>
      {#if pause === undefined}
        <button type="button" aria-expanded={choosing} onclick={() => (bell = choosingToggled(bell))}>Pause</button>
      {:else}
        <button type="button" onclick={() => setPause(undefined)}>Resume</button>
      {/if}
      <button
        type="button"
        disabled={history.length === 0}
        onclick={() => notifications.dismiss(history.map(({ id }) => id))}
      >
        Clear all
      </button>
    </header>
    {#if pause !== undefined}
      <p class="paused">{pausedFor(pause, Date.now())}. Critical notifications still show.</p>
    {:else if choosing}
      <div class="lengths" role="group" aria-label="Pause notifications">
        {#each LENGTHS as { length, label } (length)}
          <button type="button" onclick={() => pauseFor(length)}>{label}</button>
        {/each}
      </div>
    {/if}
    {#snippet kept(notification: Notification)}
      <Card
        {notification}
        hidden={fromPrivate.has(notification.id)}
        closeLabel="Clear"
        onclose={() => notifications.dismiss([notification.id])}
        onpress={(key) => {
          close();
          pressed(notification, key);
        }}
        ontyped={() => panel?.focus()}
      />
    {/snippet}
    {#if history.length === 0}
      <p>Nothing here.</p>
    {:else if grouping === "app"}
      {#each groups as { app, notifications: sent } (app)}
        {@const name = app === "" ? "Other apps" : app}
        <section
          class="group"
          aria-label={name}
          data-domicile-private={sent.some(({ id }) => fromPrivate.has(id)) ? "" : undefined}
        >
          <div class="group-head">
            <h3 class="app">{name}</h3>
            <button
              type="button"
              aria-label={`Clear ${name}'s notifications`}
              onclick={() => notifications.dismiss(sent.map(({ id }) => id))}
            >
              Clear
            </button>
          </div>
          {#each sent as notification (keyOf(notification))}
            {@render kept(notification)}
          {/each}
        </section>
      {/each}
    {:else}
      {#each history as notification (keyOf(notification))}
        {@render kept(notification)}
      {/each}
    {/if}
  </div>
{:else if shown.length > 0}
  <div class="panel" role="status">
    {#each shown as notification (keyOf(notification))}
      {@const key = keyOf(notification)}
      <Card
        {notification}
        hidden={fromPrivate.has(notification.id)}
        lifetime={toastMs(notification)}
        closeLabel="Hide"
        onexpire={() => hide(key)}
        onclose={() => {
          hide(key);
          onclose?.();
        }}
        onpress={(action) => {
          hide(key);
          onclose?.();
          pressed(notification, action);
        }}
        ontyped={() => onclose?.()}
      />
    {/each}
  </div>
{/if}

<style>
  .bell {
    display: inline-flex;
  }

  .count {
    padding: 0 5px;
    border-radius: 8px;
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
    font-size: 10px;
    line-height: 14px;
  }

  .panel {
    position: fixed;
    top: calc(var(--bar-height) + 8px);
    right: 8px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(400px, calc(100cqw - 16px));
    max-height: calc(100cqh - var(--bar-height) - 16px);
    overflow-y: auto;
    white-space: normal;
    user-select: text;
    filter: drop-shadow(var(--ui-shadow-drop));
  }

  .history {
    padding: 10px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 10px;
    background: var(--ui-global-dark-background);
    box-sizing: border-box;
    outline: none;
  }

  .history:focus-visible {
    outline: 2px solid var(--ui-accent-normal);
    outline-offset: -2px;
  }

  header {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .title {
    flex: 1;
    margin: 0;
    font-size: inherit;
    font-weight: bold;
  }

  header button {
    padding: 3px 10px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  header button:disabled {
    opacity: 0.5;
  }

  .paused {
    margin: 0;
    color: var(--ui-status-warning);
    font-size: 11px;
  }

  .lengths {
    display: flex;
    gap: 6px;
    justify-content: flex-end;
  }

  .lengths button {
    padding: 3px 10px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    font-size: 11px;
  }

  .lengths button:hover,
  header button:hover:not(:disabled) {
    background: var(--ui-border-normal);
  }

  .grouping {
    display: inline-flex;
  }

  .grouping button {
    border-radius: 0;
    font-size: 11px;
  }

  .grouping button:first-child {
    border-radius: 6px 0 0 6px;
  }

  .grouping button:last-child {
    border-radius: 0 6px 6px 0;
  }

  .grouping button[aria-pressed="true"] {
    background: var(--ui-border-normal);
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .group-head {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--ui-global-dark-foreground);
    font-size: 12px;
  }

  .app {
    flex: 1;
    margin: 0;
    font-size: inherit;
    font-weight: bold;
  }

  .group-head button {
    padding: 2px 8px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  p {
    margin: 0;
    color: var(--palette-gray);
  }
</style>
