<!--
  The network on the bar: wired, the Wi-Fi signal, or offline, dimmed while
  the internet is out of reach. The tooltip names the link. A click opens the
  panel of wired ports and Wi-Fi.
-->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { InterfaceKind, type NetworkInterface, watchInterfaces } from "@domicile-desktop/system-network/interfaces";
  import { LinkKind, type Network, watchNetwork } from "@domicile-desktop/system-network/network";
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";

  import { shownOf } from "./network";
  import NetworkPanel from "./NetworkPanel.svelte";

  const {
    onclose,
  }: {
    /** The panel closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const domicile = useDomicile();
  const reading = listen<Result<Network, SystemError>>(
    acrossLocks(domicile.session, (on) => watchNetwork(domicile, on)),
  );
  const interfaces = listen<Result<NetworkInterface[], SystemError>>((on) => watchInterfaces(domicile, on));
  const wired = $derived(
    interfaces.current?.match({
      Ok: (all) => all.filter(({ kind }) => kind === InterfaceKind.Wired),
      Err: () => [],
    }) ?? [],
  );
  const shown = $derived(
    shownOf(
      reading.current,
      wired.some(({ up }) => up),
    ),
  );

  // Nerd Font icons: Wi-Fi by signal in quarters, a cable, and Wi-Fi off.
  const WIFI = ["\u{f091f}", "\u{f0922}", "\u{f0925}", "\u{f0928}"];
  const icon = $derived.by(() => {
    switch (shown.link.kind) {
      case LinkKind.Wifi:
        return WIFI[Math.min(3, Math.floor(shown.link.strength * 4))];
      case LinkKind.Wired:
      case LinkKind.Other:
        return "\u{f0200}";
      case LinkKind.None:
        return "\u{f05aa}";
    }
  });

  let open = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    open = false;
    onclose?.();
  };
</script>

<span class="network" bind:this={item}>
  <BarItem title={shown.label} onclick={() => (open ? shut() : (open = true))}>
    <span class:offline={!shown.online || shown.link.kind === LinkKind.None}>{icon}</span>
  </BarItem>
</span>

{#if open}
  <BarPanel {item} label="Network" width="420px" onclose={shut}>
    <NetworkPanel {wired} />
  </BarPanel>
{/if}

<style>
  .network {
    display: inline-flex;
  }

  .offline {
    color: var(--palette-yellow);
  }
</style>
