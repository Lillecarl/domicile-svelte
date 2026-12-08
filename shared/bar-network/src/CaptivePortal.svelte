<!--
  A captive portal's sign-in page, over the desk, while the desk's network
  has one. It closes by itself once the portal lets the desk through; closed
  by hand, it shows again only on another network. Mount it once per desk.
-->
<script lang="ts">
  import { checkPortal } from "@domicile-desktop/system-network/portal";
  import { watchNetwork } from "@domicile-desktop/system-network/network";
  import { acrossLocks, useDomicile } from "@domicile-svelte/svelte";

  import { followPortals } from "./portal";

  const {
    onclose,
  }: {
    /** The page went, with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const domicile = useDomicile();
  let url = $state<string>();

  const followed = followPortals({
    watch: acrossLocks(domicile.session, (on) => watchNetwork(domicile, on)),
    check: () => checkPortal(domicile),
    show: (shown) => {
      url = shown;
      if (shown === undefined) {
        onclose?.();
      }
    },
    report: (error) => console.warn("[network] no answer checking for a captive portal:", error.message),
  });
  $effect(() => () => followed.stop());

  const dismiss = () => {
    followed.dismiss();
    url = undefined;
    onclose?.();
  };

  // The engine loads `src` when the element connects.
  const page = (src: string) => (box: HTMLElement) => {
    const element = document.createElement("webview");
    element.setAttribute("src", src);
    box.append(element);
    domicile.windows.focusShell();
    element.focus();
    return () => element.remove();
  };

  const keydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
    }
  };
</script>

{#if url !== undefined}
  <div class="scrim">
    <div class="dialog" role="dialog" aria-label="Sign in to the network" tabindex="-1" onkeydown={keydown}>
      <header>
        <h2>Sign in to the network</h2>
        <button type="button" onclick={dismiss}>Close</button>
      </header>
      {#key url}
        <div class="page" {@attach page(url)}></div>
      {/key}
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    background: #11111b99;
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(960px, calc(100cqw - 32px));
    padding: 12px;
    border: 2px solid var(--ui-accent-normal);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    box-shadow: 0 12px 48px #000c;
    color: var(--ui-global-normal-foreground);
    font:
      14px "Hack Nerd Font",
      monospace;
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
