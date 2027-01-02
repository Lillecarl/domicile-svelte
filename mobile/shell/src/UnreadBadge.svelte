<!-- The count on an app's icon of what is unread in it, at the top right of
     the nearest positioned element. Draws nothing for 0. Its size is the
     icon's: larger text would cover the icon. -->
<script lang="ts">
  const { count }: { count: number } = $props();
</script>

{#if count > 0}
  <span class="unread fixed-text" role="img" aria-label="{count} unread">{count}</span>
{/if}

<style>
  .unread {
    position: absolute;
    top: 0;
    left: calc(50% + 10px);
    min-width: 1.6em;
    padding: 0 0.4em;
    border-radius: 0.8em;
    /* An icon that is a letter has the badge's own colour. */
    box-shadow: 0 0 0 2px var(--ui-global-normal-background);
    box-sizing: border-box;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-size: var(--ui-text-small);
    line-height: 1.6;
    text-align: center;
  }
</style>
