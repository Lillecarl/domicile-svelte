<!-- The home screen, over the apps while it shows: the time, the date, the
     dock of the most used apps, and a search pill that opens the apps with
     the keyboard up. A swipe up anywhere on it, from the bottom edge, or the
     pill's arrow shows every app. -->
<script lang="ts">
  import type { Item } from "@domicile-svelte/launcher";
  import { minutes } from "@domicile-svelte/svelte";

  import { type HomeDrag, homeDragged, homeLifted, type HomeSwipe } from "./home";

  const {
    dock,
    top,
    bottom,
    onrun,
    onsearch,
    onkeypad,
    onapps,
    onswipe,
    wallpaper,
  }: {
    /** The most used apps, filled from use. */
    dock: readonly Item[];
    /** Pixels at the top it keeps clear: the status bar. */
    top: number;
    /** Pixels at the bottom it keeps clear: the navigation bar. */
    bottom: number;
    onrun: (item: Item) => void;
    onsearch: () => void;
    /** Opens the T9 keypad. */
    onkeypad: () => void;
    onapps: () => void;
    /** A finger pulling the drawer up from anywhere on home, a step at a time. */
    onswipe: (swipe: HomeSwipe) => void;
    /** A picture drawn whole in the middle, as a URL; none for the theme's colour alone. */
    wallpaper?: string;
  } = $props();

  const clock = minutes();
  const time = $derived(clock.current.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
  const date = $derived(clock.current.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }));

  // Not state: nothing draws from it.
  let drag: { id: number; at: HomeDrag } | undefined;
  const pressed = (event: PointerEvent) => {
    if (event.isPrimary) {
      drag = { id: event.pointerId, at: { startY: event.clientY, lastY: event.clientY, pulling: false } };
    }
  };
  const moved = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) {
      return;
    }
    const was = drag.at.pulling;
    const [at, swipes] = homeDragged(drag.at, event.clientY);
    drag = { ...drag, at };
    // Held from here, so the press under the finger is no tap on an app.
    if (!was && at.pulling && event.currentTarget instanceof Element) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    swipes.forEach(onswipe);
  };
  const lifted = (event: PointerEvent) => {
    if (drag?.id === event.pointerId) {
      homeLifted(drag.at, event.type === "pointercancel").forEach(onswipe);
      drag = undefined;
    }
  };
</script>

<div
  class="home"
  role="region"
  aria-label="Home"
  style:padding-top="{top + 24}px"
  style:padding-bottom="{bottom + 16}px"
  style:--wallpaper={wallpaper === undefined ? undefined : `url("${wallpaper}")`}
  onpointerdown={pressed}
  onpointermove={moved}
  onpointerup={lifted}
  onpointercancel={lifted}
>
  <div class="glance">
    <time>{time}</time>
    <span class="date">{date}</span>
  </div>

  <div class="dock" role="group" aria-label="Most used apps">
    {#each dock as item (item.key)}
      <button class="app" type="button" aria-label={item.label} onclick={() => onrun(item)}>
        {#if item.icon !== undefined}
          <img src={item.icon} alt="" />
        {:else}
          <span class="letter" aria-hidden="true">{item.label.charAt(0).toLocaleUpperCase()}</span>
        {/if}
      </button>
    {/each}
  </div>

  <div class="pill">
    <button class="search" type="button" onclick={onsearch}>Search apps and the web</button>
    <button class="round" type="button" aria-label="Keypad" onclick={onkeypad}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        {#each [5, 12, 19] as y (y)}
          {#each [5, 12, 19] as x (x)}
            <circle cx={x} cy={y} r="2.2" fill="currentColor" />
          {/each}
        {/each}
      </svg>
    </button>
    <button class="round" type="button" aria-label="All apps" onclick={onapps}>⌃</button>
  </div>
</div>

<style>
  .home {
    position: absolute;
    inset: 0;
    /* Over the apps, under the drawer and the bars. */
    z-index: 8;
    display: flex;
    flex-direction: column;
    padding-inline: 20px;
    box-sizing: border-box;
    background: var(--wallpaper, none) center / min(80%, 60vh) no-repeat var(--ui-global-normal-background);
    color: var(--ui-global-normal-foreground);
    /* A drag here pulls the drawer: the page pans nothing under it. */
    touch-action: none;
  }

  .glance {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  time {
    font-size: 64px;
    font-weight: 300;
    line-height: 1;
  }

  .date {
    color: var(--ui-global-dark-foreground);
    font-size: 16px;
  }

  .dock {
    margin-top: auto;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    justify-items: center;
    padding: 12px 4px;
    border-radius: 28px;
    background: var(--ui-global-dark-background);
  }

  .app {
    width: 56px;
    height: 56px;
    padding: 0;
    border: none;
    border-radius: 16px;
    background: none;
  }

  .app:active {
    background: var(--ui-global-light-background);
  }

  img {
    width: 48px;
    height: 48px;
    object-fit: contain;
  }

  .letter {
    display: inline-grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-size: 22px;
  }

  .pill {
    display: flex;
    gap: 8px;
    margin-top: 14px;
  }

  .search {
    flex: 1;
    padding: 12px 18px;
    border: none;
    border-radius: 24px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-dark-foreground);
    font: inherit;
    font-size: 15px;
    text-align: left;
    /* One line at any display size: a larger one cuts the words short. */
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .round {
    display: grid;
    place-items: center;
    width: 46px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: inherit;
    font-size: 20px;
  }
</style>
