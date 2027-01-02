<!-- An app to run: its icon, or its first letter, over its name, with a mark
     on an Android app and a count of what is unread in it. -->
<script lang="ts">
  import type { Item } from "@domicile-svelte/launcher";
  import { mdAndroid } from "@domicile-svelte/theme/glyphs";

  import { isAndroid } from "./home";
  import UnreadBadge from "./UnreadBadge.svelte";

  const {
    item,
    unread = 0,
    onrun,
  }: {
    item: Item;
    /** How much in it was not shown yet; 0 draws nothing. */
    unread?: number;
    onrun: (item: Item) => void;
  } = $props();
</script>

<button class="tile" type="button" onclick={() => onrun(item)}>
  <span class="art">
    {#if item.icon !== undefined}
      <img class="icon" src={item.icon} alt="" />
    {:else}
      <span class="icon letter" aria-hidden="true">{item.label.charAt(0).toLocaleUpperCase()}</span>
    {/if}
    {#if isAndroid(item.key)}
      <span class="android fixed-text" role="img" aria-label="Android app">{mdAndroid}</span>
    {/if}
  </span>
  <span class="label">{item.label}</span>
  <UnreadBadge count={unread} />
</button>

<style>
  .tile {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 4px 0;
    border: none;
    border-radius: 12px;
    background: none;
    color: inherit;
    font: inherit;
  }

  .tile:active {
    background: var(--ui-global-light-background);
  }

  .icon {
    width: 52px;
    height: 52px;
    object-fit: contain;
  }

  .art {
    position: relative;
    display: grid;
  }

  /* Waydroid's apps share names with the phone's own, such as Messages. */
  .android {
    position: absolute;
    right: -4px;
    bottom: -4px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--palette-green);
    color: var(--palette-green-on);
    font-size: var(--ui-text-small);
    line-height: 1;
  }

  .letter {
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-size: var(--ui-text-heading);
  }

  .label {
    max-width: 100%;
    overflow: hidden;
    font-size: var(--ui-text-small);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
