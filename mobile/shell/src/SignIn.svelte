<!-- A captive portal's sign-in page, over the apps, between the bars. Back,
     Home and Close leave it, and its notification stays; it goes away by
     itself once the network lets the phone through. -->
<script lang="ts">
  import { makeWebview } from "@domicile-svelte/svelte";

  const {
    url,
    network,
    top,
    bottom,
    onclose,
  }: {
    url: string;
    /** The network's name, as a person knows it. */
    network: string;
    /** The status bar's height. */
    top: number;
    /** What the page must leave free at the bottom: the navigation bar and the keyboard. */
    bottom: number;
    onclose: () => void;
  } = $props();

  const id = $props.id();
  const page = (src: string) => (box: HTMLElement) => {
    const element = makeWebview({ src });
    box.append(element);
    return () => element.remove();
  };
</script>

<div
  class="sign-in"
  role="dialog"
  tabindex="-1"
  aria-labelledby="{id}-title"
  style:top="{top}px"
  style:bottom="{bottom}px"
>
  <header>
    <h2 id="{id}-title">Sign in to {network}</h2>
    <button type="button" onclick={onclose}>Close</button>
  </header>
  {#key url}
    <div class="page" {@attach page(url)}></div>
  {/key}
</div>

<style>
  .sign-in {
    position: absolute;
    left: 0;
    right: 0;
    z-index: var(--layer-sheet);
    display: flex;
    flex-direction: column;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 8px 8px 16px;
  }
  h2 {
    margin: 0;
    overflow: hidden;
    font-size: var(--ui-text-title);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button {
    min-height: 44px;
    padding: 0 16px;
    border: none;
    border-radius: 22px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }
  .page {
    flex: 1;
    min-height: 0;
  }
  .page :global(webview) {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
