<!--
  A short toast at the bottom of the screen each time `value` changes,
  whoever changed it: a panel, a key, a script. The first known value is the
  baseline and shows nothing, so a starting shell is quiet. An undefined
  value is unknown and keeps the baseline. `--toast-bottom` places it.
-->
<script lang="ts" generics="T">
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";

  import { changeOf } from "./change";

  const {
    value,
    icon,
    text,
  }: {
    value: T | undefined;
    icon: (value: T) => string;
    text: (value: T) => string;
  } = $props();

  const SHOWN_MS = 1500;
  let last: T | undefined;
  let shown = $state<{ value: T }>();
  let hide: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const changed = changeOf(last, value);
    if (value !== undefined) {
      last = value;
    }
    if (changed !== undefined) {
      shown = changed;
      clearTimeout(hide);
      hide = setTimeout(() => (shown = undefined), SHOWN_MS);
    }
  });
  $effect(() => () => clearTimeout(hide));
</script>

{#if shown !== undefined}
  <div class="toast" role="status" transition:fade={{ duration: prefersReducedMotion.current ? 0 : 150 }}>
    <span class="icon" aria-hidden="true">{icon(shown.value)}</span>
    <span>{text(shown.value)}</span>
  </div>
{/if}

<style>
  .toast {
    position: fixed;
    z-index: 30;
    bottom: var(--toast-bottom, 48px);
    left: 50%;
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 14px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 8px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font-weight: bold;
    transform: translateX(-50%);
    pointer-events: none;
    filter: drop-shadow(0 4px 12px #0008);
  }
  .icon {
    font-size: 24px;
    font-weight: normal;
  }
</style>
