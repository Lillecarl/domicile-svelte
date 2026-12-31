<!-- The running apps as cards, newest first, side by side: a tap shows one, a
     swipe up closes it, and Close all closes every one. Under them, the apps
     used last whose windows are closed, to open again. -->
<script lang="ts">
  import type { Item } from "@domicile-svelte/launcher";
  import { type DeskPoint, between, pointerAt } from "@domicile-svelte/svelte";
  import { SvelteMap } from "svelte/reactivity";

  import AppTile from "./AppTile.svelte";

  type Card = { key: string; title: string; app: string; private: boolean };

  const {
    cards,
    recent,
    iconOf,
    preview,
    top,
    bottom,
    onshow,
    onclose,
    oncloseall,
    onrun,
  }: {
    cards: readonly Card[];
    /** Apps used last, with no window open. */
    recent: readonly Item[];
    iconOf: (app: string, title?: string) => string | undefined;
    /** A still of the window's last frame, as an image URL; none for one asleep or drawn by the shell. */
    preview: (key: string) => Promise<string | undefined> | undefined;
    /** Pixels at the top it keeps clear: the status bar. */
    top: number;
    /** Pixels at the bottom it keeps clear: the navigation bar. */
    bottom: number;
    onshow: (key: string) => void;
    onclose: (key: string) => void;
    oncloseall: () => void;
    onrun: (item: Item) => void;
  } = $props();
  const recentHeading = $props.id();

  // Taken once each while Recents shows: a still of a window behind does not change.
  // A capture changes the window list, so `cards` changes under each one;
  // asked tracks what was asked for without reading what came back.
  const stills = new SvelteMap<string, string>();
  const asked = new Set<string>();
  $effect(() => {
    for (const { key } of cards) {
      if (!asked.has(key)) {
        asked.add(key);
        void preview(key)?.then((still) => {
          if (still !== undefined) {
            stills.set(key, still);
          }
        });
      }
    }
  });

  // A card a finger holds, and how far up it has moved.
  let held = $state<{ key: string; pointer: number; from: DeskPoint; lift: number }>();
  // How far up a card goes before it closes.
  const CLOSE_AT = 120;

  const down = (event: PointerEvent, key: string) => {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    held = { key, pointer: event.pointerId, from: pointerAt(event), lift: 0 };
  };
  const move = (event: PointerEvent) => {
    if (held?.pointer === event.pointerId) {
      held.lift = Math.max(0, -between(held.from, pointerAt(event)).y);
    }
  };
  const up = (event: PointerEvent, key: string) => {
    if (held?.pointer !== event.pointerId) {
      return;
    }
    // From the release too: a fast flick may send no move between.
    const lift = Math.max(held.lift, -between(held.from, pointerAt(event)).y);
    held = undefined;
    if (lift > CLOSE_AT) {
      onclose(key);
    } else if (lift < 8) {
      onshow(key);
    }
  };
</script>

<div class="recents" style:padding-top="{top + 16}px" style:padding-bottom="{bottom + 16}px">
  {#if cards.length === 0}
    <p class="empty">No apps running</p>
  {:else}
    <div class="cards" role="list" aria-label="Running apps">
      {#each cards as card (card.key)}
        {const lift = $derived(held?.key === card.key ? held.lift : 0)}
        {const icon = $derived(iconOf(card.app, card.title))}
        {const still = $derived(stills.get(card.key))}
        <div
          class={["card", { moving: lift > 0 }]}
          role="listitem"
          aria-label={card.private ? "Private window" : card.title}
          style:translate="0 {-lift}px"
          style:opacity={1 - Math.min(1, lift / (CLOSE_AT * 2))}
          onpointerdown={(event) => down(event, card.key)}
          onpointermove={move}
          onpointerup={(event) => up(event, card.key)}
          onpointercancel={() => (held = undefined)}
        >
          <div class="head">
            {#if icon !== undefined}<img class="small" src={icon} alt="" />{/if}
            <!-- The card's pointer handlers show it for a finger; this click is the keyboard's
                 and a screen reader's (detail 0), so a tap does not show it twice. -->
            <button
              class="title"
              type="button"
              onclick={(event) => {
                if (event.detail === 0) onshow(card.key);
              }}
            >
              {card.private ? "Private window" : card.title}
            </button>
            <button
              class="close hit"
              type="button"
              aria-label="Close {card.private ? 'the private window' : card.title}"
              onpointerdown={(event) => event.stopPropagation()}
              onclick={() => onclose(card.key)}
            >
              ✕
            </button>
          </div>
          <div class={["face", { shot: still !== undefined }]}>
            {#if still !== undefined}
              <img class="still" src={still} alt="" />
            {:else if icon !== undefined}
              <img class="big" src={icon} alt="" />
            {:else}
              <span class="letter" aria-hidden="true">{card.title.charAt(0).toLocaleUpperCase()}</span>
            {/if}
          </div>
        </div>
      {/each}
    </div>
    <button class="all" type="button" onclick={oncloseall}>Close all</button>
  {/if}
  {#if recent.length > 0}
    <section class="recent" aria-labelledby={recentHeading}>
      <h2 id={recentHeading}>Recently used</h2>
      <div class="row">
        {#each recent as item (item.key)}<AppTile {item} {onrun} />{/each}
      </div>
    </section>
  {/if}
</div>

<style>
  .recents {
    position: absolute;
    inset: 0;
    /* Over the apps and the home screen, under the drawer and the bars. */
    z-index: var(--layer-home);
    display: flex;
    flex-direction: column;
    gap: 16px;
    box-sizing: border-box;
    /* Opaque: a native window under Recents keeps its last frame, which would show through. */
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
  }

  .empty {
    margin: auto;
    color: var(--ui-global-dark-foreground);
  }

  .cards {
    flex: 1;
    display: flex;
    gap: 16px;
    align-items: center;
    padding: 0 15%;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    touch-action: pan-x;
  }

  .card {
    /* Of the screen, not of the padded row: 70% of that made a card far
       narrower than a window, and its still lost both sides. */
    flex: 0 0 70vw;
    height: 78%;
    display: flex;
    flex-direction: column;
    scroll-snap-align: center;
    border-radius: 20px;
    overflow: hidden;
    background: var(--ui-global-normal-background);
    box-shadow: 0 6px 24px color-mix(in srgb, var(--palette-black) 35%, transparent);
    transition:
      translate 160ms ease-out,
      opacity 160ms ease-out;
  }

  .moving {
    transition: none;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    background: var(--ui-global-light-background);
  }

  .small {
    width: 20px;
    height: 20px;
  }

  .title {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    overflow: hidden;
    font-size: var(--ui-text-small);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .close {
    width: 32px;
    height: 32px;
    margin: -6px -8px -6px 0;
    border: none;
    border-radius: 50%;
    background: none;
    color: inherit;
    font-size: calc(var(--ui-icon) * 0.8);
  }

  .close:active {
    background: var(--ui-global-normal-background);
  }

  .face {
    flex: 1;
    display: grid;
    place-items: center;
  }

  .shot {
    display: block;
    overflow: hidden;
  }

  /* The window's whole width: a window lower than the card, as over the
     keyboard, leaves room under it and loses no side. */
  .still {
    display: block;
    width: 100%;
  }

  .big {
    width: 96px;
    height: 96px;
    object-fit: contain;
  }

  .letter {
    display: grid;
    place-items: center;
    width: 96px;
    height: 96px;
    border-radius: 50%;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-size: 44px;
  }

  .recent {
    padding: 0 16px;
  }

  h2 {
    margin: 0 0 8px;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
    font-weight: normal;
  }

  .row {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 4px;
  }

  .all {
    align-self: center;
    padding: 10px 22px;
    border: none;
    border-radius: 20px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }
</style>
