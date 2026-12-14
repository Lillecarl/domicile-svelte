<!--
  Hidden while the config lists one keymap or none, as there is nothing to switch to.
  A switch, by click or by key, shows the new keymap's name at the pointer for a moment,
  following it as it moves.
-->
<script lang="ts">
  import { BarItem } from "@domicile-svelte/bar";
  import {
    type Screen,
    type ScreenPoint,
    contains,
    deskPoint,
    fromListening,
    listen,
    screenOf,
    toScreen,
    useDomicile,
  } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { fade } from "svelte/transition";

  import { near, type Point } from "./near";
  import { nextKeymap } from "./switch";

  /** How long the name stays at the pointer after a switch. */
  const SHOWN_MS = 1200;

  const {
    onclicked,
  }: {
    /** A click took the keyboard to the bar: hand it back. */
    onclicked?: () => void;
  } = $props();

  const { keyboard, pointer } = useDomicile();
  const keymaps = listen(fromListening(() => keyboard.keymaps(), "the keymaps"));
  const listed = $derived(keymaps.current?.keymaps ?? []);
  const active = $derived(listed.find((keymap) => keymap.name === keymaps.current?.active));

  const reducedMotion = new MediaQuery("prefers-reduced-motion: reduce");
  let switched = $state<{ name: string; at: ScreenPoint; screen: Screen } | undefined>();
  let anchor = $state<HTMLElement>();
  let labelWidth = $state(0);
  let labelHeight = $state(0);
  const place = $derived(
    switched &&
      near(
        switched.at,
        { height: labelHeight, width: labelWidth },
        { height: switched.screen.area.height, width: switched.screen.area.width },
      ),
  );

  // Not state: the effect compares against them without depending on them.
  let before: string | undefined;
  let shownName = "";
  let hide: ReturnType<typeof setTimeout> | undefined;
  let stopFollowing: (() => void) | undefined;

  const stopShowing = () => {
    clearTimeout(hide);
    stopFollowing?.();
    stopFollowing = undefined;
    switched = undefined;
  };

  // Each screen's bar has this item; the one whose screen has the pointer
  // shows the label. Off the desk, the label stays where the pointer left it.
  const moved = (at: Point | undefined) => {
    if (at !== undefined) {
      const screen = screenOf(anchor);
      const pointer = deskPoint(at);
      switched = contains(screen.area, pointer)
        ? { at: toScreen(screen, pointer), screen, name: shownName }
        : undefined;
    }
  };

  // Follows the pointer until it hides. An engine older than `follow` throws,
  // and then the label stays where the pointer was.
  const show = (name: string) => {
    shownName = name;
    if (switched !== undefined) {
      switched = { ...switched, name };
    }
    clearTimeout(hide);
    hide = setTimeout(stopShowing, SHOWN_MS);
    if (stopFollowing !== undefined) {
      return;
    }
    try {
      stopFollowing = pointer.follow(moved);
    } catch (error: unknown) {
      console.error("could not follow the pointer", error);
      pointer
        .position()
        .then(moved)
        .catch((failure: unknown) => console.error("could not find the pointer", failure));
    }
  };

  $effect(() => {
    const name = active?.name;
    if (name === undefined) {
      return;
    }
    const first = before === undefined;
    before = name;
    // Untracked: `show` reads and writes the label, and tracked, hiding it
    // would show it again.
    if (!first) {
      untrack(() => show(name));
    }
  });
  $effect(() => stopShowing);

  /** Switch to the next of the config's keymaps. */
  export const next = () => nextKeymap(keyboard);

  const clicked = () => {
    next();
    onclicked?.();
  };
</script>

{#if listed.length > 1 && active !== undefined}
  <BarItem title={active.description} onclick={clicked}>⌨ {active.name}</BarItem>
{/if}

<span class="anchor" bind:this={anchor}></span>
{#if switched && place}
  <div
    class="switched"
    role="status"
    style:left="{place.x}px"
    style:top="{place.y}px"
    bind:clientWidth={labelWidth}
    bind:clientHeight={labelHeight}
    transition:fade={{ duration: reducedMotion.current ? 0 : 150 }}
  >
    ⌨ {switched.name}
  </div>
{/if}

<style>
  .anchor {
    display: none;
  }

  .switched {
    position: fixed;
    z-index: 30;
    padding: 4px 10px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 8px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font-weight: bold;
    white-space: nowrap;
    pointer-events: none;
    filter: drop-shadow(var(--ui-shadow-drop));
  }
</style>
