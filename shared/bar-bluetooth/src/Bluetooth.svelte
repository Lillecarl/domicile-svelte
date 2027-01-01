<!--
  Bluetooth on the bar: off, on, or on with a device connected, and each
  connected device's battery in the tooltip. A click opens the panel. Hidden
  on a machine with no adapter. With `toasts`, a toast tells when Bluetooth
  turns on or off.
-->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { type Bluetooth, watchBluetooth } from "@domicile-desktop/system-bluetooth/bluetooth";
  import { BarItem, BarPanel, ChangeToast } from "@domicile-svelte/bar";
  import { listen, useDomicile } from "@domicile-svelte/svelte";
  import { mdBluetooth, mdBluetoothConnect, mdBluetoothOff } from "@domicile-svelte/theme/glyphs";

  import { labelOf } from "./bluetooth";
  import BluetoothPanel from "./BluetoothPanel.svelte";

  const {
    toasts = false,
  }: {
    /** Toast each time Bluetooth turns on or off. Set it on one item per desk. */
    toasts?: boolean;
  } = $props();

  const domicile = useDomicile();
  const reading = listen<Result<Bluetooth, SystemError>>((on) => watchBluetooth(domicile, on));
  const bluetooth = $derived(reading.current?.match({ Ok: (read) => read, Err: () => undefined }));
  const failure = $derived(reading.current?.match({ Ok: () => undefined, Err: (error) => error.message }));
  const on = $derived(bluetooth?.adapters.some(({ powered }) => powered) ?? false);
  const connected = $derived(bluetooth?.devices.filter((device) => device.connected) ?? []);
  const known = $derived((bluetooth?.adapters.length ?? 0) > 0 ? on : undefined);

  let open = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    open = false;
  };
</script>

{#if (bluetooth?.adapters.length ?? 0) > 0 || failure !== undefined}
  <span class="bluetooth" bind:this={item}>
    <BarItem
      title={failure === undefined ? labelOf(on, connected) : `Bluetooth unavailable: ${failure}`}
      expanded={open}
      lit={on}
      onclick={() => (open ? shut() : (open = true))}
    >
      <span
        class={{ off: !on }}
        role="img"
        aria-label={!on ? "Bluetooth off" : connected.length > 0 ? "Bluetooth connected" : "Bluetooth on"}
      >
        {#if !on}{mdBluetoothOff}{:else if connected.length > 0}{mdBluetoothConnect}{:else}{mdBluetooth}{/if}
      </span>
    </BarItem>
  </span>
{/if}

{#if toasts}
  <ChangeToast
    value={known}
    icon={(now) => (now ? mdBluetooth : mdBluetoothOff)}
    text={(now) => (now ? "Bluetooth on" : "Bluetooth off")}
  />
{/if}

{#if open}
  <BarPanel {item} label="Bluetooth" width="400px" onclose={shut}>
    {#if bluetooth !== undefined}
      <BluetoothPanel {bluetooth} />
    {:else}
      <p class="failure" title={failure}>Couldn't read Bluetooth: its service does not answer</p>
    {/if}
  </BarPanel>
{/if}

<style>
  .bluetooth {
    display: inline-flex;
  }

  .off {
    opacity: 0.5;
  }

  .failure {
    margin: 0;
    padding: 12px;
    color: var(--ui-status-warning);
  }
</style>
