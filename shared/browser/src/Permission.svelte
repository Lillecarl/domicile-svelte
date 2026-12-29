<!-- A site asks for a permission. Over the page, which cannot draw over it. -->
<script lang="ts">
  import { after } from "@domicile-svelte/svelte";

  export type Request = {
    site: string;
    asks: string;
    /** Allow or block the site, stored for it. */
    allow: () => void;
    deny: () => void;
    /** Close without choosing; nothing is stored. */
    dismiss: () => void;
  };

  const { request }: { request: Request } = $props();

  // A click meant for the page must not land on a button that just appeared.
  const HOLD_MS = 500;
  let ready = $state(false);
  $effect(() => {
    void request;
    ready = false;
    return after(HOLD_MS, () => (ready = true));
  });
</script>

<div class="permission" role="alertdialog" aria-label="Permission request">
  <span class="words"><strong>{request.site}</strong> asks to {request.asks}</span>
  <button type="button" class="allow" disabled={!ready} onclick={request.allow}>Allow</button>
  <button type="button" disabled={!ready} onclick={request.deny}>Block</button>
  <button type="button" aria-label="Not now" title="Not now" onclick={request.dismiss}>✕</button>
</div>

<style>
  .permission {
    position: absolute;
    top: 8px;
    left: 8px;
    right: 8px;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    max-width: 640px;
    margin: 0 auto;
    padding: 8px 12px;
    border: 1px solid var(--ui-status-warning);
    border-radius: 8px;
    background: var(--ui-global-normal-background);
    box-shadow: var(--ui-shadow-lg);
    color: var(--ui-global-normal-foreground);
    font: var(--ui-text) var(--ui-font);
  }

  .words {
    flex: 1;
    min-width: 12em;
    overflow-wrap: anywhere;
  }

  button {
    padding: 3px 12px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  button:not(:disabled):hover {
    background: var(--ui-border-normal);
  }

  .allow {
    background: var(--ui-status-success);
    color: var(--ui-status-success-on);
  }

  .allow:not(:disabled):hover {
    background: var(--palette-cyan);
  }

  button:disabled {
    opacity: 0.5;
  }
</style>
