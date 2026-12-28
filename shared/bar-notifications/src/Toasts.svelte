<!-- The toasts up, as cards: each goes when it expires, is hidden or is
     pressed. The parent places them and keeps their state (toasting.ts). -->
<script lang="ts">
  import type { Notification } from "@domicile-desktop/sdk/notification";

  import Card from "./Card.svelte";
  import { keyOf, toastMs } from "./toasting";

  const {
    shown,
    fromPrivate,
    onhide,
    onpress,
  }: {
    /** The notifications to toast, in order. */
    shown: readonly Notification[];
    /** The ids a private window sent, which agents never see. */
    fromPrivate: ReadonlySet<number>;
    /** The toast `key` (keyOf) went. */
    onhide: (key: string) => void;
    /** A press on one of the notification's actions, after its toast went. */
    onpress: (notification: Notification, action: string) => void;
  } = $props();
</script>

{#if shown.length > 0}
  <div class="toasts" role="status">
    {#each shown as notification (keyOf(notification))}
      {const key = $derived(keyOf(notification))}
      <Card
        {notification}
        hidden={fromPrivate.has(notification.id)}
        lifetime={toastMs(notification)}
        closeLabel="Hide"
        onexpire={() => onhide(key)}
        onclose={() => onhide(key)}
        onpress={(action) => {
          onhide(key);
          onpress(notification, action);
        }}
      />
    {/each}
  </div>
{/if}

<style>
  .toasts {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>
