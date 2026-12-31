<!-- The status bar's connection icons, as a phone shows them: Bluetooth
     while on, Wi-Fi while joined, and the cellular signal with its
     technology, such as 4G, and a mark while calls do not get through. Icons only: the
     status bar is one button that opens the notification center, and the
     quick settings there hold the panels. -->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { type Bluetooth, watchBluetooth } from "@domicile-desktop/system-bluetooth/bluetooth";
  import { LinkKind, type Network, watchNetwork } from "@domicile-desktop/system-network/network";
  import { accessOf, isRegistered } from "@domicile-svelte/modem";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";
  import { mdBluetooth, mdBluetoothConnect, mdPhoneAlert, mdRecordRec } from "@domicile-svelte/theme/glyphs";

  import { useModemWatch } from "./modem-watch";
  import { UNREACHABLE } from "./reach";
  import { cellIcon, wifiIcon } from "./status";

  const {
    unreachable,
    recording,
  }: {
    /** Whether a call is being written to a file. */
    recording: boolean;
    /** Whether calls do not reach this phone, though it has a network. */
    unreachable: boolean;
  } = $props();

  const domicile = useDomicile();
  const network = listen<Result<Network, SystemError>>(
    acrossLocks(domicile.session, (on) => watchNetwork(domicile, on)),
  );
  const bluetooth = listen<Result<Bluetooth, SystemError>>((on) => watchBluetooth(domicile, on));
  const modem = listen(useModemWatch());

  const link = $derived(network.current?.match({ Ok: (read) => read.link, Err: () => undefined }));
  const wifi = $derived(link?.kind === LinkKind.Wifi ? wifiIcon(link.strength) : undefined);
  const found = $derived(modem.current?.match({ Ok: ({ modem }) => modem, Err: () => undefined }));
  const cell = $derived(found === undefined ? undefined : cellIcon(isRegistered(found) ? found.signal : undefined));
  const access = $derived(found !== undefined && isRegistered(found) ? accessOf(found.access) : "");
  const bt = $derived.by(() => {
    const read = bluetooth.current?.match({ Ok: (each) => each, Err: () => undefined });
    if (read === undefined || !read.adapters.some(({ powered }) => powered)) {
      return undefined;
    }
    return read.devices.some(({ connected }) => connected) ? mdBluetoothConnect : mdBluetooth;
  });
</script>

{#if bt !== undefined}<span role="img" aria-label="Bluetooth on">{bt}</span>{/if}
{#if wifi !== undefined}<span role="img" aria-label="Wi-Fi">{wifi}</span>{/if}
{#if recording}<span class="recording" role="img" aria-label="Recording the call">{mdRecordRec}</span>{/if}
{#if unreachable}<span role="img" aria-label={UNREACHABLE.summary}>{mdPhoneAlert}</span>{/if}
{#if cell !== undefined}<span role="img" aria-label={access === "" ? "Cellular signal" : `Cellular signal, ${access}`}>
    {#if access !== ""}<small>{access}</small>{/if}{cell}
  </span>{/if}

<style>
  span {
    display: inline-flex;
    align-items: center;
    font-size: var(--ui-text-small);
    line-height: 1;
  }

  .recording {
    color: var(--ui-status-error);
  }

  small {
    margin-right: 1px;
    font-size: var(--ui-text-small);
    font-weight: bold;
  }
</style>
