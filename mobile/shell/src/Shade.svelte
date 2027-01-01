<!-- The notification center, pulled down from the top edge: the date, quick
     settings and every notification kept. `pull` is how far it is down, from
     0 (gone) to 1 (open); a finger moves it either way, and it settles at
     either end. -->
<script lang="ts">
  import { type Snippet, flushSync } from "svelte";
  import { flip } from "svelte/animate";
  import { cubicOut } from "svelte/easing";
  import { DEFAULT_NOTIFICATION_ACTION, type Notification } from "@domicile-desktop/sdk/notification";
  import Card from "@domicile-svelte/bar-notifications/card";
  import { keyOf } from "@domicile-svelte/bar-notifications/toasting";
  import {
    arrange,
    dragToReorder,
    minutes,
    motionMs,
    parseKeys,
    quickSlide,
    type Point,
    rectOf,
    tapOrHold,
    useDomicile,
    watch,
  } from "@domicile-svelte/svelte";
  import { mdPencil } from "@domicile-svelte/theme/glyphs";

  import { aboutLine, readAbout } from "./about";
  import { type Pull, slidOff } from "./pull";
  import { GRID, LOT, QUICK_HIDDEN, QUICK_ORDER, type QuickLayout, type QuickTile, relocate } from "./quick";
  import type { Recording } from "./recording";
  import RecordingCard from "./RecordingCard.svelte";
  import { swipe } from "./swipe";

  const {
    pull,
    dragging,
    tiles,
    columns,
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
    /** Tiles in a row, as `tileColumns` has it. */
    columns: number;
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
    void readAbout(files).then((parts) => {
      about = aboutLine(parts);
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

  // The list scrolls under a finger until it is at its bottom; only then does
  // a finger moving up in it push the shade. A finger anywhere else on the
  // shade is the shade's own: Chromium's pan would cancel the pull.
  let listAtBottom = $state(true);
  const mayPull = (event: PointerEvent) =>
    !(event.target instanceof Element && event.target.closest(".list") !== null) || listAtBottom;
  const followBottom = (list: HTMLElement) => {
    const measure = () => (listAtBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 1);
    measure();
    const changes = new MutationObserver(measure);
    changes.observe(list, { childList: true, subtree: true });
    list.addEventListener("scroll", measure, { passive: true });
    return () => {
      changes.disconnect();
      list.removeEventListener("scroll", measure);
    };
  };

  // A notification a finger slides sideways, and how far; let go far or fast
  // enough, it clears. A press in its reply field types, never slides.
  let listWidth = $state(0);
  let slid = $state<{ id: Notification["id"]; offset: number }>();
  const slide = (id: Notification["id"], step: Pull) => {
    if (step.phase === "begin") {
      slid = { id, offset: 0 };
    } else if (slid?.id !== id) {
      return;
    } else if (step.phase === "update") {
      slid.offset += step.dy;
    } else {
      if (slidOff(slid.offset, listWidth, step)) {
        notifications.dismiss([id]);
      }
      slid = undefined;
    }
  };
  const mayClear = (event: PointerEvent) =>
    !(event.target instanceof Element && event.target.closest("input, textarea") !== null);

  // Rearranging the quick settings. Only a hold on the edit button starts
  // it, so a stray tap does not; closing the shade ends it.
  let editing = $state(false);
  $effect(() => {
    if (pull === 0) {
      editing = false;
    }
  });
  let layout: QuickLayout = $state.raw({
    order: parseKeys(localStorage.getItem(QUICK_ORDER)),
    hidden: parseKeys(localStorage.getItem(QUICK_HIDDEN)),
  });
  const keyOfTile = ({ key }: QuickTile) => key;
  const shown = $derived(
    arrange(
      tiles.filter(({ key }) => !layout.hidden.includes(key)),
      keyOfTile,
      layout.order,
    ),
  );
  const parked = $derived(
    arrange(
      tiles.filter(({ key }) => layout.hidden.includes(key)),
      keyOfTile,
      layout.hidden,
    ),
  );

  // The held tile follows the finger: its translate is where the finger took
  // it, less where the grid now lays it out. The others slide to their places.
  let held: string | undefined = $state();
  let shade: HTMLElement | undefined = $state();
  let start: Point | undefined;
  const moved = new WeakMap<HTMLElement, Point>();
  const tileOf = (key: string) => {
    const found = shade?.querySelector(`[data-quick-key="${CSS.escape(key)}"]`);
    return found instanceof HTMLElement ? found : undefined;
  };
  const follow = (key: string, offset: Point) => {
    if (held !== key) {
      held = key;
      flushSync();
    }
    const tile = tileOf(key);
    if (tile === undefined) {
      return;
    }
    const shift = moved.get(tile) ?? { x: 0, y: 0 };
    const { left, top } = rectOf(tile);
    const laid = { x: left - shift.x, y: top - shift.y };
    start ??= laid;
    const next = { x: start.x + offset.x - laid.x, y: start.y + offset.y - laid.y };
    moved.set(tile, next);
    tile.style.transition = "none";
    tile.style.translate = `${next.x}px ${next.y}px`;
  };
  const drop = (key: string) => {
    const tile = tileOf(key);
    held = undefined;
    start = undefined;
    if (tile !== undefined) {
      moved.delete(tile);
      tile.style.transition = "translate 180ms ease-out, scale 150ms ease-out";
      tile.style.translate = "";
    }
  };
  const drag = (event: PointerEvent, key: string) => {
    if (!editing) {
      return;
    }
    dragToReorder(
      event,
      key,
      "data-quick-key",
      (target) => {
        const next = relocate(layout, shown.map(keyOfTile), parked.map(keyOfTile), key, target);
        if (next === layout) {
          return;
        }
        layout = next;
        localStorage.setItem(QUICK_ORDER, JSON.stringify(next.order));
        localStorage.setItem(QUICK_HIDDEN, JSON.stringify(next.hidden));
        flushSync();
      },
      { follow: (offset) => follow(key, offset), drop: () => drop(key) },
    );
  };
  // The held tile keeps to the finger, not to a slide of its own.
  const settle = (node: Element, rects: { from: DOMRect; to: DOMRect }, { still }: { still: boolean }) =>
    still ? { duration: 0 } : flip(node, rects, { duration: motionMs(220), easing: cubicOut });
</script>

{#if pull > 0}
  <!-- A touch on the scrim reaches nothing behind it and leaves the shade
       open; a swipe up on it pushes the shade shut. -->
  <div
    class="scrim"
    style:opacity={pull * 0.6}
    role="presentation"
    onpointerdown={(event) => event.preventDefault()}
    {@attach swipe("up", onswipe)}
  ></div>
  <div
    class={["shade", { dragging }]}
    role="dialog"
    aria-label="Notification center"
    style:translate="0 {(pull - 1) * 100}%"
    bind:this={shade}
    {@attach editing ? undefined : swipe("up", onswipe, mayPull)}
  >
    <header>
      <span class="time">{time}</span>
      <span class="date">{date}</span>
    </header>
    <div class={["quick", { editing }]} style:--columns={columns}>
      <div class="tiles" data-quick-key={GRID}>
        {#each shown as tile (tile.key)}
          <!-- svelte-ignore a11y_no_static_element_interactions (a drag reorders while editing; the tile's own button is what the keyboard reaches) -->
          <div
            class={["tile", { wide: tile.wide, held: held === tile.key }]}
            data-quick-key={tile.key}
            onpointerdown={(event) => drag(event, tile.key)}
            animate:settle={{ still: held === tile.key }}
          >
            {@render tileView(tile)}
          </div>
        {/each}
      </div>
      {#if editing}
        <div class="lot" data-quick-key={LOT} transition:quickSlide>
          <p class="lot-label">{parked.length === 0 ? "Drag a tile here to hide it" : "Hidden"}</p>
          <div class="tiles">
            {#each parked as tile (tile.key)}
              <!-- svelte-ignore a11y_no_static_element_interactions (a drag reorders while editing; the tile's own button is what the keyboard reaches) -->
              <div
                class={["tile", { wide: tile.wide, held: held === tile.key }]}
                data-quick-key={tile.key}
                onpointerdown={(event) => drag(event, tile.key)}
                animate:settle={{ still: held === tile.key }}
              >
                {@render tileView(tile)}
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
    <div class="rows">{@render rows()}</div>
    <div class={["list", { bottom: listAtBottom }]} bind:clientWidth={listWidth} {@attach followBottom}>
      {#each recordings as recording (recording.id)}
        <RecordingCard {recording} />
      {/each}
      {#if history.length === 0}
        <p class="empty">No notifications</p>
      {:else}
        {#each history as notification (keyOf(notification))}
          {const offset = $derived(slid?.id === notification.id ? slid.offset : 0)}
          <div
            class={["slide", { sliding: slid?.id === notification.id }]}
            style:translate="{offset}px 0"
            style:opacity={listWidth > 0 ? 1 - Math.min(1, Math.abs(offset) / listWidth) : 1}
            {@attach swipe("sideways", (step) => slide(notification.id, step), mayClear)}
          >
            <Card
              {notification}
              closeLabel="Clear"
              onclose={() => notifications.dismiss([notification.id])}
              onpress={(key) => pressed(notification, key)}
            />
          </div>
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
        class={["edit", "hit", { editing }]}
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

{#snippet tileView(tile: QuickTile)}
  <!-- Inert while editing: a press is a drag, never the tile's own action. -->
  <div class={["body", { "fixed-text": tile.wide }]} inert={editing}>{@render tile.body()}</div>
  <span class="caption">{tile.caption}</span>
{/snippet}

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: var(--layer-panel);
    background: var(--palette-black);
    touch-action: none;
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
    touch-action: none;
  }

  .rows {
    display: grid;
    gap: 12px;
  }

  /* A phone on its side: the tiles left; the sliders and the notifications right. */
  @media (orientation: landscape) and (max-height: 500px) {
    .shade {
      display: grid;
      grid-template:
        "header rows" auto
        "quick rows" auto
        "quick list" minmax(0, 1fr)
        "quick foot" auto
        "handle handle" auto / 1fr 1fr;
      column-gap: 32px;
    }

    header {
      grid-area: header;
    }

    .quick {
      grid-area: quick;
    }

    .rows {
      grid-area: rows;
    }

    .list {
      grid-area: list;
    }

    .foot {
      grid-area: foot;
    }

    .handle {
      grid-area: handle;
      justify-self: center;
    }
  }

  .dragging {
    transition: none;
  }

  .slide {
    transition:
      translate 180ms ease-out,
      opacity 180ms ease-out;
  }

  .slide.sliding {
    transition: none;
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .time {
    font-size: var(--ui-text-display);
  }

  .date {
    color: var(--ui-global-dark-foreground);
  }

  /* --columns tiles a row, each column as wide as a round button, the rest of the
     width spread between them: a tile that spans two columns lines up with
     the circles above and below. --tile and --gap are for the tiles' own
     captions. BarItem takes its height from --bar-height. An item that shows
     only an icon is as wide as it is tall: a circle. */
  .quick {
    --bar-height: 52px;
    --tile: calc(var(--bar-height) - 8px);
    --gap: calc((100cqw - var(--columns) * var(--tile)) / (var(--columns) - 1));
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  /* Dense: a later one-column tile fills the cell a wide one left empty at
     the end of a row. */
  .tiles {
    display: grid;
    grid-template-columns: repeat(var(--columns), var(--tile));
    grid-auto-flow: row dense;
    justify-content: space-between;
    align-items: start;
    row-gap: 12px;
  }

  /* Where tiles go to be hidden, there only while rearranging. */
  .lot {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 64px;
    padding: 8px 12px;
    margin: 0 -12px;
    border: 1px dashed var(--ui-border-normal);
    border-radius: 16px;
  }

  .lot-label {
    margin: 0;
    font-size: var(--ui-text-small);
    text-align: center;
    color: var(--ui-global-dark-foreground);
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

  /* Lifted under the finger; the tiles under it are what it lands on. */
  .editing .tile.held {
    z-index: 1;
    scale: 1.15;
    animation: none;
    pointer-events: none;
    filter: drop-shadow(0 4px 8px rgb(0 0 0 / 50%));
  }

  .editing .tile {
    transition: scale 150ms ease-out;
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

  /* No side padding: Sound's two levels, each as wide as 100%, fit two
     columns only so (fp4: 139px with 6px padding at 14px, against 129px).
     Two classes: beats .quick's item rule. */
  .tile.wide :global(.item) {
    flex: 1;
    padding: 0;
    font-size: var(--ui-text-small);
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
    font-size: var(--ui-text-small);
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
    touch-action: pan-y;
  }

  /* At its bottom the engine pans only a finger moving down; one moving up is the shade's. */
  .list.bottom {
    touch-action: pan-up;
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
    font-size: var(--ui-text-small);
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
    font-size: var(--ui-text-small);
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
    font-size: calc(var(--ui-icon) * 0.8);
  }

  :global(:root[data-hand="left"]) .edit {
    grid-column: 1;
    justify-self: start;
  }

  .edit.editing {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-size: var(--ui-text-small);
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
