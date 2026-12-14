<!--
  A captive portal's sign-in page, over the desk, while the desk's network
  has one. It closes by itself once the portal lets the desk through; closed
  by hand, it shows again only on another network. Mount it once per desk.
-->
<script lang="ts">
  import { checkPortal } from "@domicile-desktop/system-network/portal";
  import { watchNetwork } from "@domicile-desktop/system-network/network";
  import { acrossLocks, useDomicile } from "@domicile-svelte/svelte";
  import Modal from "@domicile-svelte/theme/modal";

  import { followPortals } from "./portal";

  const domicile = useDomicile();
  let url = $state<string>();

  const followed = followPortals({
    watch: acrossLocks(domicile.session, (on) => watchNetwork(domicile, on)),
    check: () => checkPortal(domicile),
    show: (shown) => {
      url = shown;
    },
    report: (error) => console.warn("[network] no answer checking for a captive portal:", error.message),
  });
  $effect(() => () => followed.stop());

  const dismiss = () => {
    followed.dismiss();
    url = undefined;
  };

  // The engine loads `src` when the element connects.
  const page = (src: string) => (box: HTMLElement) => {
    const element = document.createElement("webview");
    element.setAttribute("src", src);
    box.append(element);
    return () => element.remove();
  };
</script>

{#if url !== undefined}
  <Modal
    label="Sign in to the network"
    width="960px"
    focus={(card) => card.querySelector<HTMLElement>("webview")?.focus()}
    oncancel={dismiss}
  >
    <div class="body">
      <header>
        <h2>Sign in to the network</h2>
        <button type="button" onclick={dismiss}>Close</button>
      </header>
      {#key url}
        <div class="page" {@attach page(url)}></div>
      {/key}
    </div>
  </Modal>
{/if}

<style>
  .body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 15px;
  }

  button {
    padding: 4px 12px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  button:hover {
    background: var(--ui-global-light-background);
  }

  /* A portal page is laid out for a phone or a laptop; this fits either. */
  .page,
  .page :global(webview) {
    display: block;
    width: 100%;
    height: min(40rem, 70cqh);
    border-radius: 6px;
  }
</style>
