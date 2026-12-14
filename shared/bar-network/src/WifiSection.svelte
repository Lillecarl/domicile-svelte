<!--
  The Wi-Fi section, ported from manganese's: a switch for the radio, the
  connection with its details folded away and Disconnect, then the other
  networks in range, each joined with a click; a new secured one asks for
  its passphrase first. The saved networks, with auto-join and forget, fold
  out from the heading. Scans when opened. A refusal shows where it was
  asked, with the service's words in its tooltip. Nothing without a Wi-Fi
  device.
-->
<script lang="ts">
  import type { Option, Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import type { Addressing } from "@domicile-desktop/system-network/interfaces";
  import {
    connectWifi,
    disconnectWifi,
    forgetWifi,
    scanWifi,
    setWifiAutoJoin,
    setWifiEnabled,
    type Wifi,
    type WifiNetwork,
  } from "@domicile-desktop/system-network/wifi";
  import { Requests, useDomicile } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";
  import {
    mdLock,
    mdWifiStrength1,
    mdWifiStrength2,
    mdWifiStrength3,
    mdWifiStrength4,
  } from "@domicile-svelte/theme/glyphs";

  import Details from "./Details.svelte";
  import { addressRowsOf, needsPassphrase, signalOf, speedOf, summaryOf } from "./network";

  const {
    reading,
    addresses,
  }: {
    /** `undefined` until the service answers. */
    reading: Result<Option<Wifi>, SystemError> | undefined;
    addresses: ReadonlyMap<string, Addressing> | undefined;
  } = $props();

  const domicile = useDomicile();
  const requests = new Requests<SystemError>();

  const failure = $derived(reading?.match({ Ok: () => undefined, Err: (error) => error }));
  const wifi = $derived(
    reading?.match({
      Ok: (found) => found.match({ Some: (each) => each, None: () => undefined }),
      Err: () => undefined,
    }),
  );
  const others = $derived(wifi?.networks.filter((network) => !network.connected) ?? []);
  const scanning = $derived((wifi?.scanning ?? false) || requests.pending("scan"));

  // The network whose passphrase field is open, by path.
  let asking = $state<string>();
  let passphrase = $state("");
  let savedOpen = $state(false);

  const scan = () => {
    if (wifi !== undefined) {
      const device = wifi;
      requests.run("scan", () => scanWifi(domicile, device));
    }
  };

  // Once when opened with the radio on, keyed by the device: each reading
  // hands a new object. Nobody asked, so a refusal is logged, not shown.
  const scanned = $derived(wifi?.enabled === true ? wifi.device : undefined);
  $effect(() => {
    const device = scanned;
    const found = untrack(() => wifi);
    if (device === undefined || found === undefined) {
      return;
    }
    scanWifi(domicile, found)
      .then((result) =>
        result.match({ Ok: () => undefined, Err: (error) => console.warn("[network] scan refused", error) }),
      )
      .catch((error: unknown) => console.error("[network] scan", error));
  });

  const join = (network: WifiNetwork, secret: string | undefined) => {
    if (wifi === undefined) {
      return;
    }
    const device = wifi;
    asking = undefined;
    passphrase = "";
    requests.run(network.path, () => connectWifi(domicile, device, network, secret));
  };
  const pick = (network: WifiNetwork) => {
    if (needsPassphrase(network)) {
      asking = asking === network.path ? undefined : network.path;
      passphrase = "";
    } else {
      join(network, undefined);
    }
  };

  // Nerd Font Wi-Fi icons by signal, in quarters.
  const WIFI = [mdWifiStrength1, mdWifiStrength2, mdWifiStrength3, mdWifiStrength4];
  const iconOf = (strength: number) => WIFI[Math.min(3, Math.floor(strength * 4))];
</script>

{#if reading === undefined}
  <section>
    <h2>Wi-Fi</h2>
    <p class="empty">Checking Wi-Fi…</p>
  </section>
{:else if failure !== undefined}
  <section>
    <h2>Wi-Fi</h2>
    <p class="failure" title={failure.message}>Couldn't read Wi-Fi. Close this and open it again in a moment.</p>
  </section>
{:else if wifi !== undefined}
  {@const device = wifi}
  <section>
    <header>
      <h2>Wi-Fi</h2>
      <span class="actions">
        {#if device.saved.length > 0}
          <button type="button" class="ghost" aria-expanded={savedOpen} onclick={() => (savedOpen = !savedOpen)}>
            {device.saved.length} saved <span aria-hidden="true">{savedOpen ? "▾" : "▸"}</span>
          </button>
        {/if}
        {#if device.enabled}
          <button type="button" class="ghost" title="Scan" aria-label="Scan" disabled={scanning} onclick={scan}>
            <span class:spinning={scanning} aria-hidden="true">⟳</span>
          </button>
        {/if}
        <label class="switch">
          <input
            type="checkbox"
            checked={device.enabled}
            disabled={requests.pending("power")}
            onchange={() => requests.run("power", () => setWifiEnabled(domicile, device, !device.enabled))}
          />
          <span class="slider" aria-hidden="true"></span>
          <span class="hidden">Wi-Fi</span>
        </label>
      </span>
    </header>
    {#if requests.failed("power") !== undefined}
      <p class="failure" title={requests.failed("power")?.message}>
        {device.enabled ? "Couldn't turn Wi-Fi off" : "Couldn't turn Wi-Fi on"}
      </p>
    {/if}

    {#if savedOpen}
      <ul class="saved">
        {#each device.saved as saved (saved.profile)}
          <li>
            <div class="row saved-row">
              <span class="name" title={saved.ssid}>{saved.ssid}</span>
              <label class="auto" title="Join it by itself when it is in range">
                <input
                  type="checkbox"
                  checked={saved.autoJoin}
                  disabled={requests.pending(`auto:${saved.profile}`)}
                  onchange={() =>
                    requests.run(`auto:${saved.profile}`, () =>
                      setWifiAutoJoin(domicile, device, saved, !saved.autoJoin),
                    )}
                />
                auto-join
              </label>
              <button
                type="button"
                class="forget"
                title="Forget {saved.ssid}"
                aria-label="Forget {saved.ssid}"
                disabled={requests.pending(`forget:${saved.profile}`)}
                onclick={() => requests.run(`forget:${saved.profile}`, () => forgetWifi(domicile, device, saved))}
              >
                ✕
              </button>
            </div>
            {#if requests.failed(`forget:${saved.profile}`) !== undefined || requests.failed(`auto:${saved.profile}`) !== undefined}
              <p
                class="failure"
                title={(requests.failed(`forget:${saved.profile}`) ?? requests.failed(`auto:${saved.profile}`))
                  ?.message}
              >
                Couldn't change {saved.ssid}
              </p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if !device.enabled}
      <p class="empty">Wi-Fi is off. Turn it on to see networks nearby.</p>
    {:else}
      {#if device.connection !== undefined}
        {@const connection = device.connection}
        <div class="row connected">
          <span class="icon" aria-hidden="true">{iconOf(connection.strength)}</span>
          <span class="text">
            <span class="name" title={connection.ssid}>{connection.ssid}</span>
            <span class="detail">{summaryOf(connection)}</span>
          </span>
          <button
            type="button"
            class="action quiet"
            disabled={requests.pending("disconnect")}
            onclick={() => requests.run("disconnect", () => disconnectWifi(domicile, device))}
          >
            {requests.pending("disconnect") ? "…" : "Disconnect"}
          </button>
        </div>
        <Details
          rows={[
            ...(connection.bitrate === undefined
              ? []
              : [["Speed", [speedOf(connection.bitrate)]] as [string, string[]]]),
            ...addressRowsOf(addresses, device.interface),
            ...(connection.ip === undefined ? [] : [["DNS", connection.ip.dns] as [string, string[]]]),
            ["Interface", [device.interface]],
            ["Hardware address", [device.hardwareAddress]],
          ]}
        />
        {#if requests.failed("disconnect") !== undefined}
          <p class="failure" title={requests.failed("disconnect")?.message}>Couldn't disconnect</p>
        {/if}
      {/if}

      {#if others.length > 0}
        <ul>
          {#each others as network (network.path)}
            {@const pending = requests.pending(network.path)}
            {@const failed = requests.failed(network.path)}
            <li>
              <button
                type="button"
                class="row network-row"
                title="{network.ssid}, {signalOf(network.strength)} signal{network.secured ? ', secured' : ''}"
                disabled={pending}
                onclick={() => pick(network)}
              >
                <span class="icon" aria-hidden="true">{iconOf(network.strength)}</span>
                <span class="text">
                  <span class="name">{network.ssid}</span>
                  {#if pending}<span class="detail">Connecting…</span>{:else if network.profile !== undefined}<span
                      class="detail"
                    >
                      Saved
                    </span>{/if}
                </span>
                {#if network.secured}<span class="lock" role="img" aria-label="secured">{mdLock}</span>{/if}
              </button>
              {#if asking === network.path}
                <form
                  class="passphrase"
                  onsubmit={(event) => {
                    event.preventDefault();
                    join(network, passphrase);
                  }}
                >
                  <!-- svelte-ignore a11y_autofocus (the field opens on the user's own press, which asks for it) -->
                  <input type="password" aria-label="Passphrase for {network.ssid}" bind:value={passphrase} autofocus />
                  <button type="submit" class="action">Join</button>
                </form>
              {/if}
              {#if failed !== undefined}
                <p class="failure" title={failed.message}>Couldn't connect to {network.ssid}</p>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}

      {#if device.connection === undefined && others.length === 0}
        <p class="empty">{scanning ? "Looking for networks…" : "No networks nearby."}</p>
      {:else if others.length === 0 && !scanning}
        <p class="empty">No other networks nearby.</p>
      {/if}
      {#if requests.failed("scan") !== undefined}
        <p class="failure" title={requests.failed("scan")?.message}>Couldn't look for networks</p>
      {/if}
    {/if}
  </section>
{/if}

<style>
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

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
  }

  h2 {
    margin: 0;
    color: var(--ui-accent-normal);
    font-size: 12px;
    font-weight: bold;
    text-transform: uppercase;
  }

  .actions {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  button {
    border: 0;
    border-radius: 6px;
    font: inherit;
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .ghost {
    padding: 1px 6px;
    background: none;
    color: var(--ui-global-dark-foreground);
    font-size: 12px;
  }

  .ghost:hover {
    background: var(--ui-global-light-background);
  }

  .spinning {
    display: inline-block;
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinning {
      animation: none;
    }

    .slider,
    .slider::after {
      transition: none;
    }
  }

  .row {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 8px;
    align-items: center;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
    color: inherit;
    text-align: left;
  }

  .network-row:hover:not(:disabled) {
    background: var(--ui-global-light-background);
  }

  .connected {
    outline: 1px solid var(--ui-border-normal);
  }

  .icon {
    color: var(--ui-accent-normal);
  }

  .lock {
    color: var(--ui-global-dark-foreground);
  }

  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .detail {
    color: var(--ui-global-dark-foreground);
    font-size: 11px;
  }

  .action {
    padding: 3px 10px;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .action.quiet {
    background: var(--ui-border-normal);
    color: var(--ui-global-normal-foreground);
  }

  .passphrase {
    display: flex;
    gap: 6px;
    margin: 0 8px;
  }

  .passphrase input {
    flex: 1;
    min-width: 0;
    padding: 3px 6px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
  }

  .saved {
    margin-bottom: 8px;
  }

  .saved-row {
    grid-template-columns: 1fr auto auto;
  }

  .auto {
    display: flex;
    gap: 4px;
    align-items: center;
    color: var(--ui-global-dark-foreground);
    font-size: 11px;
  }

  .forget {
    padding: 3px 6px;
    background: none;
    color: var(--ui-global-dark-foreground);
  }

  .forget:hover {
    background: var(--ui-global-light-background);
  }

  .failure {
    margin: 0;
    color: var(--ui-status-warning);
    font-size: 12px;
  }

  .empty {
    margin: 0;
    color: var(--ui-global-dark-foreground);
  }

  .switch {
    position: relative;
    display: inline-block;
    width: 34px;
    height: 18px;
  }

  .switch input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .slider {
    position: absolute;
    inset: 0;
    border-radius: 9px;
    background: var(--ui-border-normal);
    pointer-events: none;
    transition: background 120ms;
  }

  .slider::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ui-global-normal-foreground);
    transition: translate 120ms;
  }

  input:checked + .slider {
    background: var(--ui-accent-normal);
  }

  input:checked + .slider::after {
    translate: 16px 0;
  }

  input:focus-visible + .slider {
    outline: 2px solid var(--ui-accent-normal);
  }

  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
