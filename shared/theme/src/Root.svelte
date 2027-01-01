<!-- The desk's base rules and the tokens that do not change with the scheme.
     `paint` sets the scheme's colours and `--ui-font` on the root; this
     cascades them into every element. Render it once at the top of a shell. -->
<script lang="ts">
  import { TOUCH_ATTRIBUTE } from "./css";

  /** A touch screen's sizes in place of a desk's: a phone's shell and apps pass it. */
  const { touch = false }: { touch?: boolean } = $props();

  $effect(() => {
    document.documentElement.toggleAttribute(TOUCH_ATTRIBUTE, touch);
  });
</script>

<style>
  /* The text size setting's factor: `paint` sets it on the root. */
  :global(:root) {
    --ui-text-scale: 1;
  }

  /* Text in a box whose size is fixed, such as a key: it keeps its own size. */
  :global(.fixed-text) {
    --ui-text-scale: 1;
  }

  /* From small up: small, body (`--ui-text`), title, heading, display. On
     .fixed-text again: a var() resolves where it is declared. */
  :global(:root),
  :global(.fixed-text) {
    --ui-text: calc(13px * var(--ui-text-scale));
    --ui-text-small: calc(12px * var(--ui-text-scale));
    --ui-text-title: calc(15px * var(--ui-text-scale));
    --ui-text-heading: calc(18px * var(--ui-text-scale));
    --ui-text-display: calc(22px * var(--ui-text-scale));
  }

  /* Sizes every component takes, so a phone gets its own without asking. */
  :global(:root) {
    --ui-icon: 13px;
    /* The least height and width of something to press. */
    --ui-target: 24px;
    /* The least height of one entry in a list. */
    --ui-row: 20px;
  }

  /* A finger needs 44px; the phone's text is 16px, as Android's and iOS's. */
  :global(:root[data-touch]),
  :global(:root[data-touch] .fixed-text) {
    --ui-text: calc(16px * var(--ui-text-scale));
    --ui-text-small: calc(14px * var(--ui-text-scale));
    --ui-text-title: calc(20px * var(--ui-text-scale));
    --ui-text-heading: calc(24px * var(--ui-text-scale));
    --ui-text-display: calc(28px * var(--ui-text-scale));
  }

  :global(:root[data-touch]) {
    --ui-icon: 20px;
    --ui-target: 44px;
    --ui-row: 48px;
  }

  /* A finger that rests on an icon drags its picture otherwise, and the
     engine takes the press from the button. */
  :global(:root[data-touch] :is(button, [role="button"]) img) {
    -webkit-user-drag: none;
  }

  /* A control drawn smaller than --ui-target keeps its look and takes a
     press over the whole target: the box grows around it, never shrinks. */
  :global(.hit) {
    position: relative;
  }

  :global(.hit::after) {
    content: "";
    position: absolute;
    inset: min(0px, calc((100% - var(--ui-target)) / 2));
  }

  :global(:root) {
    /* A shell sets its own on the element that holds its bar. Nothing here
       derives from it: a var() resolves where it is declared, so a derived
       token would keep this value under that element. */
    --bar-height: 32px;

    /* Shadows are black whatever the scheme: a light scheme's dark colour
       would lift a panel off a light page by too little. */
    --ui-shadow-sm: 0 2px 10px #0007;
    --ui-shadow-md: 0 4px 16px #0008;
    --ui-shadow-lg: 0 8px 24px #000a;
    --ui-shadow-xl: 0 12px 48px #000c;
    /* For `filter: drop-shadow()`, which follows a panel's arrow. */
    --ui-shadow-drop: 0 4px 12px #0008;
    --ui-scrim: #0008;

    /* The desk's layers, lowest first. A component that floats over others
       names one; a z-index number of 10 or more anywhere else fails a test.
       Two things on one layer stack in DOM order, so a scrim comes first. */
    --layer-float: 6; /* picture-in-picture, over a fullscreen window */
    --layer-home: 8; /* the phone's home and recents, over its apps */
    --layer-drawer: 9; /* the phone's app drawer and dialer */
    --layer-bar: 10; /* bars and what hangs off them */
    --layer-toast: 17; /* the phone's toasts */
    --layer-sheet: 18; /* the phone's bottom sheets */
    --layer-panel: 20; /* bar panels, the launcher, the shade */
    --layer-dialog: 30; /* portal dialogs and change notices, over panels */
    --layer-popup: 40; /* menus, tooltips, a frozen screen */
    --layer-flash: 100; /* a screenshot's flash */
    --layer-takeover: 500; /* the phone's touchpad mode, over all but the lock */
    --layer-dim: 900; /* the phone's idle dim, over the desk, under the lock */
    --layer-lock: 1000; /* the lock screen and blanked monitors */
    --layer-input: 100000; /* the phone's keyboard, over the lock */
    --layer-dark: 150000; /* the phone's black cover as its screen is off, over everything a cheek could press */
    --layer-touches: 200000; /* the phone's touch markers, over everything */

    font-family: var(--ui-font);
    color: var(--ui-global-normal-foreground);
    accent-color: var(--ui-accent-normal);
    scrollbar-color: var(--ui-border-normal) transparent;
  }

  /* Every CSS transition jumps when the user asks for less motion. Code that
     moves things asks @domicile-svelte/svelte's reducedMotion instead. */
  @media (prefers-reduced-motion: reduce) {
    :global(*),
    :global(*::before),
    :global(*::after) {
      transition-duration: 0s !important;
    }
  }

  /* Not on the root, whose size is the rem. */
  :global(body) {
    font-size: var(--ui-text);
  }

  /* Not inherited, unlike the colour. */
  :global(*) {
    scrollbar-width: thin;
  }

  /* Form controls take the engine's own face, not the page's, so an icon
     glyph in a button would have no font. */
  :global(button),
  :global(input),
  :global(select),
  :global(textarea) {
    font-family: inherit;
  }

  /* Every tooltip the shell draws, a page's or its own, looks the same. Its
     owner places it and sets nothing else here. */
  :global([role="tooltip"]) {
    box-sizing: border-box;
    width: max-content;
    padding: 5px 9px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: color-mix(in srgb, var(--ui-tooltip-background) 85%, transparent);
    color: var(--ui-tooltip-foreground);
    font: var(--ui-text-small) var(--ui-font);
    white-space: pre-line;
    overflow-wrap: anywhere;
    box-shadow: var(--ui-shadow-md);
    pointer-events: none;
  }

  /* Read by a screen reader, drawn nowhere. Not `display: none`, which hides
     it from the reader too. */
  :global(.visually-hidden) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
