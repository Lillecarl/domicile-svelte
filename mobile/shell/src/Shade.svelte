<!-- The notification center, pulled down from the top edge: the date, quick
     settings and every notification kept. `pull` is how far it is down, from
     0 (gone) to 1 (open); a finger moves it either way, and it settles at
     either end. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { DEFAULT_NOTIFICATION_ACTION, type Notification } from "@domicile-desktop/sdk/notification";
  import Card from "@domicile-svelte/bar-notifications/card";
  import { keyOf } from "@domicile-svelte/bar-notifications/toasting";
  import {
    arrange,
    dragToReorder,
    minutes,
    moveTo,
    parseKeys,
    tapOrHold,
    useDomicile,
    watch,
  } from "@domicile-svelte/svelte";
  import { mdPencil } from "@domicile-svelte/theme/glyphs";

  import { aboutLine, newestGeneration, prettyName } from "./about";
  import type { Pull } from "./pull";
  import { QUICK_ORDER, type QuickTile } from "./quick";
  import type { Recording } from "./recording";
  import RecordingCard from "./RecordingCard.svelte";
  import { swipe } from "./swipe";

  const {
    pull,
    dragging,
    tiles,
    rows,
    recordings = [],
    onclose,
    onswipe,
    onshow,
    onpress,
  }: {
    pull: number;
    /** A finger moves it, so it follows without easing. */
    dragging: boolean;
    /** The quick settings, in their own order unless the user set one. */
    tiles: readonly QuickTile[];
    /** Full-width rows under the tiles, such as sliders. */
    rows: Snippet;
    /** The shell's own screen recordings, each with its controls. */
    recordings?: readonly Recording[];
    onclose: () => void;
    /** A finger pushing it back up from anywhere on it, a step at a time. */
    onswipe: (pull: Pull) => void;
    /** A press on a page's notification: show its browser window. */
    onshow: (id: string) => void;
    /** A press on any other notification's body. */
    onpress?: (notification: Notification) => void;
  } = $props();

  const { notifications, files } = useDomicile();

  // What the phone runs, read on each open: a switch moves the generation.
  let about = $state("");
  $effect(() => {
    if (pull === 0) {
      return;
    }
    const text = async (path: string) => (await files.readText(path)).unwrapOr("");
    void Promise.all([
      text("/etc/os-release"),
      files.readDir("/nix/var/nix/profiles"),
      text("/proc/sys/kernel/osrelease"),
    ]).then(([osRelease, profiles, kernel]) => {
      about = aboutLine({
        os: prettyName(osRelease),
        generation: newestGeneration(
          profiles.match({ Ok: (entries) => entries.map(({ name }) => name), Err: () => [] }),
        ),
        kernel: kernel.trim() || undefined,
      });
    });
  });
  const list = watch(notifications, "change", () => notifications.list);
  const history = $derived((list.current ?? []).toReversed());
  const clock = minutes();
  const date = $derived(
    clock.current.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }),
  );
  const time = $derived(clock.current.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));

  const pressed = (notification: Notification, key: string) => {
    onclose();
    if (key === DEFAULT_NOTIFICATION_ACTION && notification.browserWindow !== undefined) {
      onshow(notification.browserWindow);
    } else if (key === DEFAULT_NOTIFICATION_ACTION) {
      onpress?.(notification);
    }
  };

  // Rearranging the quick settings. Only a hold on the edit button starts
  // it, so a stray tap does not; closing the shade ends it.
  let editing = $state(false);
  $effect(() => {
    if (pull === 0) {
      editing = false;
    }
  });
  let order = $state.raw(parseKeys(localStorage.getItem(QUICK_ORDER)));
  const shown = $derived(arrange(tiles, ({ key }) => key, order));
  const drag = (event: PointerEvent, key: string) => {
    if (editing) {
      dragToReorder(event, key, "data-quick-key", (target) => {
        order = moveTo(
          order,
          shown.map((tile) => tile.key),
          key,
          target,
        );
        localStorage.setItem(QUICK_ORDER, JSON.stringify(order));
      });
    }
  };
</script>

{#if pull > 0}
  <!-- The scrim closes it on a press. -->
  <div
    class="scrim"
    style:opacity={pull * 0.6}
    role="presentation"
    onpointerdown={(event) => {
      event.preventDefault();
      onclose();
    }}
  ></div>
  <div
    class={["shade", { dragging }]}
    role="dialog"
    aria-label="Notification center"
    style:translate="0 {(pull - 1) * 100}%"
    {@attach editing ? undefined : swipe("up", onswipe)}
  >
    <header>
      <span class="time">{time}</span>
      <span class="date">{date}</span>
    </header>
    <div class={["quick", { editing }]}>
      {#each shown as tile (tile.key)}
        <!-- svelte-ignore a11y_no_static_element_interactions (a drag reorders while editing; the tile's own button is what the keyboard reaches) -->
        <div
          class={["tile", { wide: tile.wide }]}
          data-quick-key={tile.key}
          onpointerdown={(event) => drag(event, tile.key)}
        >
          <!-- Inert while editing: a press is a drag, never the tile's own action. -->
          <div class="body" inert={editing}>{@render tile.body()}</div>
          <span class="caption">{tile.caption}</span>
        </div>
      {/each}
      {@render rows()}
    </div>
    <div class="list">
      {#each recordings as recording (recording.id)}
        <RecordingCard {recording} />
      {/each}
      {#if history.length === 0}
        <p class="empty">No notifications</p>
      {:else}
        {#each history as notification (keyOf(notification))}
          <Card
            {notification}
            closeLabel="Clear"
            onclose={() => notifications.dismiss([notification.id])}
            onpress={(key) => pressed(notification, key)}
          />
        {/each}
        <button class="clear" type="button" onclick={() => notifications.dismiss(history.map(({ id }) => id))}>
          Clear all
        </button>
      {/if}
    </div>
    <!-- The edit button sits under the thumb of the hand the phone is set for. -->
    <div class="foot">
      <p class="about">{about}</p>
      <button
        class={["edit", { editing }]}
        type="button"
        aria-label={editing ? "Done rearranging" : "Hold to rearrange the quick settings"}
        {@attach tapOrHold({ tap: () => (editing = false), hold: () => (editing = true) })}
      >
        {editing ? "Done" : mdPencil}
      </button>
    </div>
    <button class="handle" type="button" aria-label="Close the notification center" onclick={onclose}></button>
  </div>
{/if}

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: var(--layer-panel);
    background: var(--palette-black);
  }

  .shade {
    position: absolute;
    inset: 0 0 auto;
    z-index: var(--layer-panel);
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-height: 100%;
    /* Clear of the screen's rounded corners. */
    padding: 16px 24px 8px;
    box-sizing: border-box;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    border-radius: 0 0 16px 16px;
    transition: translate 180ms ease-out;
  }

  .dragging {
    transition: none;
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .time {
    font-size: 28px;
  }

  .date {
    color: var(--ui-global-dark-foreground);
  }

  /* Five tiles a row, each column as wide as a round button, the rest of the
     width spread between them: a tile that spans two columns lines up with
     the circles above and below. --tile and --gap are for the tiles' own
     captions. BarItem takes its height from --bar-height. An item that shows
     only an icon is as wide as it is tall: a circle. */
  .quick {
    --bar-height: 52px;
    --tile: calc(var(--bar-height) - 8px);
    --gap: calc((100cqw - 5 * var(--tile)) / 4);
    container-type: inline-size;
    display: grid;
    grid-template-columns: repeat(5, var(--tile));
    justify-content: space-between;
    align-items: start;
    row-gap: 12px;
  }

  .quick :global(.item) {
    justify-content: center;
    min-width: calc(var(--bar-height) - 8px);
    padding: 0 14px;
    border-radius: 22px;
    background: var(--ui-global-light-background);
  }

  /* Lit as the Mobile tile is while its link is on. */
  .quick :global(.item[data-lit]) {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  /* Shaking while they drag, as a phone's home screen icons do. */
  .editing .tile {
    touch-action: none;
    animation: wobble 300ms ease-in-out infinite alternate;
  }

  .editing .tile:nth-child(even) {
    animation-delay: -150ms;
  }

  @keyframes wobble {
    from {
      rotate: -2deg;
    }
    to {
      rotate: 2deg;
    }
  }

  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .body {
    display: contents;
  }

  /* Sound and Battery show their levels in the pill, two columns wide. */
  .wide {
    grid-column: span 2;
    align-items: stretch;
  }

  .wide > .body > :global(*:first-child) {
    display: flex;
  }

  /* 13px: Sound's two levels, each as wide as 100%, fit two columns (fp4:
     139px at 14px against 129px). Two classes: beats .quick's item rule. */
  .tile.wide :global(.item) {
    flex: 1;
    padding: 0 6px;
    font-size: 13px;
  }

  .wide .caption {
    align-self: center;
  }

  /* One column: exactly a circle, whatever the icon's width. */
  .tile:not(.wide) :global(.item) {
    width: var(--tile);
    padding: 0;
  }

  /* Two lines kept for every caption, so a long one keeps its row level. */
  .caption {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    width: calc(var(--tile) + var(--gap));
    min-height: 2.4em;
    font-size: 11px;
    line-height: 1.2;
    text-align: center;
    color: var(--ui-global-normal-foreground);
    opacity: 0.8;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
    min-height: 0;
  }

  .empty {
    color: var(--ui-global-dark-foreground);
    text-align: center;
  }

  .clear {
    align-self: flex-end;
    border: none;
    border-radius: 16px;
    padding: 6px 14px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
  }

  .foot {
    display: grid;
    grid-template-columns: 56px 1fr 56px;
    align-items: center;
  }

  .about {
    grid-column: 2;
    margin: 0;
    color: var(--ui-global-dark-foreground);
    font-size: 12px;
    text-align: center;
  }

  .edit {
    grid-row: 1;
    grid-column: 3;
    justify-self: end;
    min-width: 40px;
    height: 32px;
    padding: 0 10px;
    border: none;
    border-radius: 16px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: 16px;
  }

  :global(.phone[data-hand="left"]) .edit {
    grid-column: 1;
    justify-self: start;
  }

  .edit.editing {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-size: 13px;
  }

  .handle {
    align-self: center;
    width: 48px;
    height: 5px;
    margin-top: 4px;
    padding: 0;
    border: none;
    border-radius: 3px;
    background: var(--ui-border-normal);
  }
</style>
