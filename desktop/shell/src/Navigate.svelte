<!--
  Arrow keys on the bar: left and right focus the neighbouring column, up and
  down show the workspace above or below. Left and right are full height,
  since moving between columns is the common step. The last key closes the
  active window, as Meta+q does, so a mouse alone can tidy the desk.
-->
<script lang="ts" module>
  export type Step = "left" | "right" | "up" | "down" | "close";
</script>

<script lang="ts">
  import { APP_FOCUS_RELEASE_REQUESTED_EVENT, type AppFocusReleaseRequest } from "@domicile-desktop/sdk/app-element";
  import { tip } from "@domicile-svelte/bar";
  import { mdChevronDown, mdChevronLeft, mdChevronRight, mdChevronUp, mdClose } from "@domicile-svelte/theme/glyphs";

  const {
    onstep,
  }: {
    onstep: (step: Step) => void;
  } = $props();

  let keys: HTMLElement | undefined = $state();

  // A press on the keys would hand the keyboard from a native window to the
  // page, and a step with nowhere to go, such as left from the leftmost
  // column, would then leave no window focused.
  $effect(() => {
    const keep = (event: Event) => {
      const { pressed } = (event as CustomEvent<AppFocusReleaseRequest>).detail;
      if (keys !== undefined && pressed !== undefined && keys.contains(pressed)) {
        event.preventDefault();
      }
    };
    document.addEventListener(APP_FOCUS_RELEASE_REQUESTED_EVENT, keep);
    return () => document.removeEventListener(APP_FOCUS_RELEASE_REQUESTED_EVENT, keep);
  });

  const KEYS: readonly { step: Step; glyph: string; title: string }[] = [
    { step: "up", glyph: mdChevronUp, title: "The workspace above" },
    { step: "left", glyph: mdChevronLeft, title: "The column to the left" },
    { step: "down", glyph: mdChevronDown, title: "The workspace below" },
    { step: "right", glyph: mdChevronRight, title: "The column to the right" },
    { step: "close", glyph: mdClose, title: "Close the window" },
  ];
</script>

<span bind:this={keys} class="keys" role="group" aria-label="Move around the desk">
  {#each KEYS as key (key.step)}
    <button
      type="button"
      class={key.step}
      aria-label={key.title}
      {@attach tip(() => key.title)}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onstep(key.step)}
    >
      {key.glyph}
    </button>
  {/each}
</span>

<style>
  .keys {
    display: inline-grid;
    grid-template-areas:
      "left up right close"
      "left down right close";
    grid-template-columns: repeat(4, 14px);
    grid-template-rows: repeat(2, 11px);
    gap: 1px;
    align-content: center;
    height: calc(var(--bar-height) - 8px);
    padding: 0 4px;
  }

  button {
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 3px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-dark-foreground);
    font: 11px var(--ui-font);
    line-height: 1;
  }

  button:hover {
    color: var(--bar-text, var(--ui-global-normal-foreground));
    background: var(--ui-border-normal);
  }

  .up {
    grid-area: up;
  }

  .left {
    grid-area: left;
  }

  .down {
    grid-area: down;
  }

  .right {
    grid-area: right;
  }

  .close {
    grid-area: close;
    margin-left: 3px;
  }

  .close:hover {
    color: var(--ui-status-error-on);
    background: var(--ui-status-error);
  }
</style>
