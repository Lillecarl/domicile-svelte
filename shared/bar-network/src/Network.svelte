<!--
  The network on the bar: wired, the Wi-Fi signal, or offline, dimmed while
  the internet is out of reach. The tooltip names the link. A click opens the
  panel of wired ports and Wi-Fi. With `toasts`, a toast tells when the Wi-Fi
  radio turns on or off.
-->
<script lang="ts">
  import type { Option, Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { InterfaceKind, type NetworkInterface, watchInterfaces } from "@domicile-desktop/system-network/interfaces";
  import { LinkKind, type Network, watchNetwork } from "@domicile-desktop/system-network/network";
  import { type Wifi, watchWifi } from "@domicile-desktop/system-network/wifi";
  import { BarItem, BarPanel, ChangeToast } from "@domicile-svelte/bar";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";
  import {
    mdEthernet,
    mdWifiOff,
    mdWifiStrength1,
    mdWifiStrength2,
    mdWifiStrength3,
    mdWifiStrength4,
    mdWifiStrengthOffOutline,
  } from "@domicile-svelte/theme/glyphs";

  import { shownOf } from "./network";
  import NetworkPanel from "./NetworkPanel.svelte";

  const {
    toasts = false,
    onclose,
  }: {
    /** Toast each time the Wi-Fi radio turns on or off. Set it on one item per desk. */
    toasts?: boolean;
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
  const WIFI = [mdWifiStrength1, mdWifiStrength2, mdWifiStrength3, mdWifiStrength4];
  const icon = $derived.by(() => {
    switch (shown.link.kind) {
      case LinkKind.Wifi:
        return WIFI[Math.min(3, Math.floor(shown.link.strength * 4))];
      case LinkKind.Wired:
      case LinkKind.Other:
        return mdEthernet;
      case LinkKind.None:
        return mdWifiOff;
    }
  });

  // Read only with `toasts`, so the watch runs only then.
  const wifi = listen<Result<Option<Wifi>, SystemError>>((on) => watchWifi(domicile, on));
  const radio = $derived(
    toasts
      ? wifi.current?.match({
          Ok: (found) => found.match({ Some: ({ enabled }) => enabled, None: () => undefined }),
          Err: () => undefined,
        })
      : undefined,
  );

  let open = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    open = false;
    onclose?.();
  };
</script>

<span class="network" bind:this={item}>
  <BarItem title={shown.label} expanded={open} onclick={() => (open ? shut() : (open = true))}>
    <span class:offline={!shown.online || shown.link.kind === LinkKind.None} role="img" aria-label="Network">
      {icon}
    </span>
  </BarItem>
</span>

{#if toasts}
  <ChangeToast
    value={radio}
    icon={(on) => (on ? WIFI[3] : mdWifiStrengthOffOutline)}
    text={(on) => (on ? "Wi-Fi on" : "Wi-Fi off")}
  />
{/if}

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
    color: var(--ui-status-warning);
  }
</style>
