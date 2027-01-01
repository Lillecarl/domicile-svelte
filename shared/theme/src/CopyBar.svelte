<!-- In place of an app's header while an item is held: Close, what Copy takes, and Copy. -->
<script lang="ts">
  const {
    what = "",
    onclose,
    oncopy,
  }: {
    /** What Copy takes, where the item held does not say it. */
    what?: string;
    onclose: () => void;
    oncopy: () => void;
  } = $props();
</script>

<button class="close" aria-label="Close" onclick={onclose}>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
  </svg>
</button>
<span class="what">{what}</span>
<button class="copy" onclick={oncopy}>Copy</button>

<style>
  button {
    min-height: var(--ui-target);
    border: 0;
    border-radius: calc(var(--ui-target) / 2);
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:active {
    background: var(--ui-global-normal-background);
  }
  .close {
    display: grid;
    place-items: center;
    width: var(--ui-target);
    padding: 0;
  }
  svg {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  .what {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .copy {
    padding-inline: 1rem;
    color: var(--ui-accent-normal);
    font-weight: 600;
  }
</style>
