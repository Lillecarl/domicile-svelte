<!-- The mobile network in quick settings: the signal, lit while mobile data
     is on. A tap opens the panel: the operator, the signal and the data
     switch. -->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { BarPanel } from "@domicile-svelte/bar";
  import {
    isRegistered,
    MobileData,
    mobileDataOf,
    type ModemSnapshot,
    setMobileData,
    watchModem,
  } from "@domicile-svelte/modem";
  import { listen, useDomicile } from "@domicile-svelte/svelte";

  import { cellIcon } from "./status";

  const {
    onclose,
  }: {
    /** The panel closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const domicile = useDomicile();
  const reading = listen<Result<ModemSnapshot, SystemError>>((on) => watchModem(domicile.dbus, on));
  const modem = $derived(reading.current?.match({ Ok: ({ modem }) => modem, Err: () => undefined }));
  const registered = $derived(modem !== undefined && isRegistered(modem));
  const data = $derived(mobileDataOf(modem));
  const lit = $derived(data === MobileData.On || data === MobileData.Connecting);
  const busy = $derived(data === MobileData.Connecting || data === MobileData.Disconnecting);

  let open = $state(false);
  let item = $state<HTMLElement>();
  let refused = $state<string>();
  const shut = () => {
    open = false;
    onclose?.();
  };

  const toggle = async () => {
    refused = undefined;
    (await setMobileData(domicile.dbus, !lit)).match({
      Ok: () => undefined,
      Err: (error) => {
        refused = error.message;
        console.warn("[mobile] data switch refused", error);
      },
    });
  };

  const DATA: Record<MobileData, string> = {
    [MobileData.Unavailable]: "No service",
    [MobileData.Off]: "Off",
    [MobileData.Connecting]: "Connecting…",
    [MobileData.On]: "On",
    [MobileData.Disconnecting]: "Turning off…",
  };
</script>

{#if modem !== undefined}
  <span class="mobile" bind:this={item}>
    <button
      type="button"
      class:lit
      aria-label="Mobile network"
      aria-expanded={open}
      onclick={() => (open ? shut() : (open = true))}
    >
      {cellIcon(registered ? modem.signal : undefined)}
    </button>
  </span>

  {#if open}
    <BarPanel {item} label="Mobile network" width="320px" onclose={shut}>
      <section>
        <header>
          <h2>Mobile network</h2>
        </header>
        <div class="row">
          <span>{registered ? modem.operator || "Registered" : "No service"}</span>
          {#if registered}<span class="dim">{modem.signal}% signal</span>{/if}
        </div>
        <div class="row">
          <span>Mobile data</span>
          <span class="actions">
            <span class="dim">{DATA[data]}</span>
            <label class="switch">
              <input
                type="checkbox"
                checked={lit}
                disabled={busy || data === MobileData.Unavailable}
                onchange={() => void toggle()}
              />
              <span class="slider" aria-hidden="true"></span>
              <span class="hidden">Mobile data</span>
            </label>
          </span>
        </div>
        {#if refused !== undefined}
          <p class="failure" title={refused}>
            {lit ? "Couldn't turn mobile data off" : "Couldn't turn mobile data on"}
          </p>
        {/if}
      </section>
    </BarPanel>
  {/if}
{/if}

<style>
  .mobile {
    display: inline-flex;
  }

  button {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: 20px;
  }

  .lit {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  h2 {
    margin: 0;
    color: var(--ui-accent-normal);
    font-size: 12px;
    font-weight: bold;
    text-transform: uppercase;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 32px;
  }

  .actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .dim {
    color: var(--ui-global-dark-foreground);
  }

  .failure {
    margin: 0;
    color: var(--ui-status-warning);
    font-size: 12px;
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

  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
