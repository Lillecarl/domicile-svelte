<!--
  The Bluetooth panel, ported from manganese's: a switch for every adapter,
  and the devices BlueZ knows, grouped as connected, paired and nearby, each
  with what can be done with it. Scans while open, so new devices appear. A
  refusal shows where it was asked, with BlueZ's words in its tooltip.
-->
<script lang="ts">
  import { Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import {
    type Bluetooth,
    connect,
    type Device,
    disconnect,
    forget,
    pair,
    setPowered,
    startDiscovery,
    stopDiscovery,
  } from "@domicile-desktop/system-bluetooth/bluetooth";
  import { Requests, useDomicile } from "@domicile-svelte/svelte";
  import { mdBluetooth } from "@domicile-svelte/theme/glyphs";

  import { detailOf, FAILED, groupsOf, primaryVerb, VERB_LABELS, type Verb } from "./bluetooth";

  const { bluetooth }: { bluetooth: Bluetooth } = $props();

  const domicile = useDomicile();
  const requests = new Requests<SystemError>();

  const powered = $derived(bluetooth.adapters.filter((adapter) => adapter.powered));
  const on = $derived(powered.length > 0);
  const searching = $derived(bluetooth.adapters.some(({ discovering }) => discovering));
  const groups = $derived(groupsOf(bluetooth.devices));

  const logged = (what: string) => (asking: Promise<Result<NonNullable<unknown>, SystemError>>) => {
    asking
      .then((result) =>
        result.match({ Ok: () => undefined, Err: (error) => console.error(`[bluetooth] ${what}`, error) }),
      )
      .catch((error: unknown) => console.error(`[bluetooth] ${what}`, error));
  };

  // Each powered adapter scans while the panel is open. Keyed by the paths: a
  // BlueZ change hands new adapter objects, which would stop and start it.
  const scanned = $derived(powered.map(({ path }) => path).join("\n"));
  $effect(() => {
    const scanning = scanned === "" ? [] : scanned.split("\n");
    for (const path of scanning) {
      logged("start scanning")(startDiscovery(domicile, path));
    }
    return () => {
      for (const path of scanning) {
        logged("stop scanning")(stopDiscovery(domicile, path));
      }
    };
  });

  const setOn = (wanted: boolean) =>
    requests.run("power", async () =>
      Result.collect(await Promise.all(bluetooth.adapters.map(({ path }) => setPowered(domicile, path, wanted)))),
    );

  const keyOf = (verb: Verb, device: Device) => `${verb}:${device.path}`;
  const VERBS: readonly Verb[] = ["connect", "disconnect", "pair", "forget"];
  const failedOf = (device: Device) =>
    VERBS.flatMap((verb) => {
      const error = requests.failed(keyOf(verb, device));
      return error === undefined ? [] : [{ verb, error }];
    })[0];

  const ask = (verb: Verb, device: Device) =>
    requests.run(keyOf(verb, device), async () => {
      switch (verb) {
        case "connect":
          return connect(domicile, device.path);
        case "disconnect":
          return disconnect(domicile, device.path);
        case "forget":
          return forget(domicile, device);
        case "pair":
          return (await pair(domicile, device.path)).andThenAsync(() => connect(domicile, device.path));
      }
    });
</script>

<div class="bluetooth">
  <header>
    <h2>Bluetooth</h2>
    <label class="switch">
      <input type="checkbox" checked={on} disabled={requests.pending("power")} onchange={() => setOn(!on)} />
      <span class="slider" aria-hidden="true"></span>
      <span class="hidden">Bluetooth</span>
    </label>
  </header>
  {#if requests.failed("power") !== undefined}
    <p class="failure" title={requests.failed("power")?.message}>
      {on ? "Couldn't turn Bluetooth off" : "Couldn't turn Bluetooth on"}
    </p>
  {/if}

  {#if !on}
    <p class="empty">Bluetooth is off. Turn it on to connect headphones, keyboards and more.</p>
  {:else}
    {#each groups as [label, devices] (label)}
      {#if devices.length > 0 || (label === "Nearby" && searching)}
        <section>
          <h3>
            {label}
            {#if label === "Nearby" && searching}<span class="searching">looking for devices…</span>{/if}
          </h3>
          <ul>
            {#each devices as device (device.path)}
              {@const verb = primaryVerb(device)}
              {@const failed = failedOf(device)}
              {@const pending = VERBS.some((each) => requests.pending(keyOf(each, device)))}
              <li>
                <div class="device">
                  <span class="icon" aria-hidden="true">{mdBluetooth}</span>
                  <span class="text">
                    <span class="name" title={device.name}>{device.name}</span>
                    <span class="detail">{detailOf(device)}</span>
                  </span>
                  <button
                    type="button"
                    class="action"
                    class:primary={device.connected}
                    disabled={pending}
                    onclick={() => ask(verb, device)}
                  >
                    {pending ? "…" : VERB_LABELS[verb]}
                  </button>
                  {#if device.paired}
                    <button
                      type="button"
                      class="forget"
                      title="Forget {device.name}"
                      aria-label="Forget {device.name}"
                      disabled={pending}
                      onclick={() => ask("forget", device)}
                    >
                      ✕
                    </button>
                  {/if}
                </div>
                {#if failed !== undefined}
                  <p class="failure" title={failed.error.message}>{FAILED[failed.verb]}</p>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    {/each}
    {#if bluetooth.devices.length === 0 && !searching}
      <p class="empty">No devices nearby. Put your device in pairing mode to see it here.</p>
    {/if}
  {/if}
</div>

<style>
  .bluetooth {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2,
  h3 {
    margin: 0;
    color: var(--ui-accent-normal);
    font-size: 12px;
    font-weight: bold;
    text-transform: uppercase;
  }

  h3 {
    margin-bottom: 4px;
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

  .searching {
    margin-left: 6px;
    color: var(--ui-global-dark-foreground);
    font-weight: normal;
    text-transform: none;
  }

  .device {
    display: grid;
    grid-template-columns: auto 1fr auto auto;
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

  .action {
    min-width: 10ch;
    padding: 3px 10px;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .action.primary {
    background: var(--ui-border-normal);
    color: var(--ui-global-normal-foreground);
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

  @media (prefers-reduced-motion: reduce) {
    .slider,
    .slider::after {
      transition: none;
    }
  }

  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
