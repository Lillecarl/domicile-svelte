<!--
  The network panel, ported from manganese's. Watches Wi-Fi and the
  addresses while open. Wired: each port with a cable, its speed, and its
  addresses folded away; a port with no cable is left out, unless the
  machine has no Wi-Fi either. Then the WireGuard tunnels plugd reads,
  where it runs: above Wi-Fi, whose networks in range can fill the panel.
  Then Wi-Fi.
-->
<script lang="ts">
  import type { Option, Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { type Addressing, type NetworkInterface, watchAddresses } from "@domicile-desktop/system-network/interfaces";
  import { type Wifi, watchWifi } from "@domicile-desktop/system-network/wifi";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";
  import { mdEthernet } from "@domicile-svelte/theme/glyphs";

  import Details from "./Details.svelte";
  import { addressRowsOf, speedOf } from "./network";
  import WifiSection from "./WifiSection.svelte";
  import WireGuardSection from "./WireGuardSection.svelte";

  const { wired }: { wired: readonly NetworkInterface[] } = $props();

  const domicile = useDomicile();
  const wifi = listen<Result<Option<Wifi>, SystemError>>(
    acrossLocks(domicile.session, (on) => watchWifi(domicile, on)),
  );
  const addressing = listen<Result<Map<string, Addressing>, SystemError>>(
    acrossLocks(domicile.session, (on) => watchAddresses(domicile, on)),
  );
  const addresses = $derived(addressing.current?.match({ Ok: (byName) => byName, Err: () => undefined }));
  const noRadio = $derived(wifi.current?.match({ Ok: (found) => found.isNone(), Err: () => false }) ?? false);
  const plugged = $derived(wired.filter(({ up }) => up));
  const ports = $derived(plugged.length === 0 && noRadio ? wired : plugged);
</script>

<div class="network">
  {#if ports.length > 0}
    <section>
      <h2>Wired</h2>
      <ul>
        {#each ports as port (port.name)}
          <li>
            <div class="row">
              <span class="icon" aria-hidden="true">{mdEthernet}</span>
              <span class="text">
                <span>{port.up ? "Connected" : "No cable"}</span>
                {#if port.up && port.speed !== undefined}<span class="detail">{speedOf(port.speed)}</span>{/if}
              </span>
            </div>
            <Details
              rows={[
                ...addressRowsOf(addresses, port.name),
                ["Interface", [port.name]],
                ["Hardware address", [port.hardwareAddress]],
              ]}
            />
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  <WireGuardSection />
  <WifiSection reading={wifi.current} {addresses} />
  {#if ports.length === 0 && noRadio}
    <p class="empty">No Wi-Fi or network port.</p>
  {/if}
</div>

<style>
  .network {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  section,
  ul,
  li {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  h2 {
    margin: 0 0 4px;
    color: var(--ui-accent-normal);
    font-size: var(--ui-text-small);
    font-weight: bold;
    text-transform: uppercase;
  }

  .row {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px;
    align-items: center;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
  }

  .icon {
    color: var(--ui-accent-normal);
  }

  .text {
    display: flex;
    flex-direction: column;
  }

  .detail {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
  }

  .empty {
    margin: 0;
    color: var(--ui-global-dark-foreground);
  }
</style>
