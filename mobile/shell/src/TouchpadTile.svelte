<!-- Quick settings' touchpad tile, and the sheet it opens: which computer
     the phone becomes a touchpad for. A tap on one is the choice. -->
<script lang="ts">
  import { mdGestureTapBox } from "@domicile-svelte/theme/glyphs";

  import { TOUCHPAD_CHOICES, type TouchpadMode } from "./touchpad";

  const {
    onchosen,
    onstart,
  }: {
    /** The sheet closed on a choice: close what opened it. */
    onchosen: () => void;
    /** Start touchpad mode as this. */
    onstart: (mode: TouchpadMode) => void;
  } = $props();

  let open = $state(false);

  const choose = (mode: TouchpadMode) => {
    open = false;
    onchosen();
    onstart(mode);
  };
</script>

<button class="tile" type="button" aria-label="Touchpad" aria-expanded={open} onclick={() => (open = !open)}>
  {mdGestureTapBox}
</button>

{#if open}
  <div class="scrim" role="presentation" onclick={() => (open = false)}></div>
  <div class="sheet" role="menu" aria-label="Touchpad for">
    {#each TOUCHPAD_CHOICES as choice (choice.mode)}
      <button type="button" role="menuitem" onclick={() => choose(choice.mode)}>
        <span class="icon" aria-hidden="true">{choice.icon}</span>
        {choice.label}
      </button>
    {/each}
    <p class="hint">Lock the phone to end it.</p>
  </div>
{/if}

<style>
  .tile {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-icon);
  }

  .scrim {
    position: fixed;
    inset: 0;
    z-index: var(--layer-panel);
    background: color-mix(in srgb, var(--palette-black) 45%, transparent);
  }

  .sheet {
    position: fixed;
    inset: auto 16px 50%;
    z-index: var(--layer-panel);
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    padding: 16px;
    translate: 0 50%;
    border-radius: 24px;
    background: var(--ui-global-dark-background);
  }

  .sheet button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 18px 8px;
    border: none;
    border-radius: 18px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: var(--ui-text);
  }

  .icon {
    font-size: calc(var(--ui-icon) * 1.3);
  }

  .hint {
    grid-column: 1 / -1;
    margin: 0;
    text-align: center;
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-text-small);
  }
</style>
