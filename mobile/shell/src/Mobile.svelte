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
    DataOutcome,
    dataOutcomeOf,
    setMobileData,
  } from "@domicile-svelte/modem";
  import { listen, useDomicile } from "@domicile-svelte/svelte";
  import Switch from "@domicile-svelte/theme/switch";

  import { useModemWatch } from "./modem-watch";
  import { cellIcon } from "./status";

  const {
    onsim,
    roams,
  }: {
    /** Ask for the SIM's code. */
    onsim: () => void;
    /** Whether mobile data may go on in another operator's network. */
    roams: boolean;
  } = $props();

  const domicile = useDomicile();
  let refused = $state<string>();
  let before: MobileData | undefined;
  const follow = (snapshot: Result<ModemSnapshot, SystemError>) =>
    snapshot.match({
      Ok: ({ modem }) => {
        const now = mobileDataOf(modem);
        const outcome = dataOutcomeOf(before, now);
        before = now;
        if (outcome === DataOutcome.Made) {
          refused = undefined;
        } else if (outcome === DataOutcome.Refused) {
          refused = "The network ended the connection as it began";
        }
      },
      Err: () => undefined,
    });
  const modemWatch = useModemWatch();
  const reading = listen<Result<ModemSnapshot, SystemError>>((on) =>
    modemWatch((snapshot) => {
      follow(snapshot);
      on(snapshot);
    }),
  );
  const modem = $derived(reading.current?.match({ Ok: ({ modem }) => modem, Err: () => undefined }));
  const registered = $derived(modem !== undefined && isRegistered(modem));
  const locked = $derived(modem?.simAsk !== undefined);
  const data = $derived(mobileDataOf(modem));
  const lit = $derived(data === MobileData.On || data === MobileData.Connecting);
  // ModemManager refuses such a connection before it begins, so its state never tells.
  const barred = $derived(data === MobileData.Off && modem?.roaming === true && !roams);
  const busy = $derived(data === MobileData.Connecting || data === MobileData.Disconnecting);

  let open = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    open = false;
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
      class={{ lit }}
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
          <span>
            {registered
              ? `${modem.operator || "Registered"}${modem.roaming ? ", roaming" : ""}`
              : locked
                ? "The SIM is locked"
                : "No service"}
          </span>
          {#if locked}
            <button
              type="button"
              class="action"
              onclick={() => {
                shut();
                onsim();
              }}
            >
              Unlock SIM
            </button>
          {/if}
          {#if registered}<span class="dim">{modem.signal}% signal</span>{/if}
        </div>
        <div class="row">
          <span>Mobile data</span>
          <span class="actions">
            <span class="dim">{barred ? "Off while roaming" : DATA[data]}</span>
            <Switch
              label="Mobile data"
              checked={lit}
              disabled={busy || barred || data === MobileData.Unavailable}
              onchange={() => void toggle()}
            />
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

  .mobile button {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-icon);
  }

  .action {
    min-height: var(--ui-target);
    padding: 0 16px;
    border: none;
    border-radius: 22px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  .mobile .lit {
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
    font-size: var(--ui-text-small);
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
    font-size: var(--ui-text-small);
  }
</style>
