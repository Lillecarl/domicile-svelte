<!-- The status bar's connection icons, as a phone shows them: Bluetooth
     while on, Wi-Fi while joined, and the cellular signal. Icons only: the
     status bar is one button that opens the notification center, and the
     quick settings there hold the panels. -->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { type Bluetooth, watchBluetooth } from "@domicile-desktop/system-bluetooth/bluetooth";
  import { LinkKind, type Network, watchNetwork } from "@domicile-desktop/system-network/network";
  import { isRegistered, type ModemSnapshot, watchModem } from "@domicile-svelte/modem";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";

  import { cellIcon, wifiIcon } from "./status";

  const domicile = useDomicile();
  const network = listen<Result<Network, SystemError>>(
    acrossLocks(domicile.session, (on) => watchNetwork(domicile, on)),
  );
  const bluetooth = listen<Result<Bluetooth, SystemError>>((on) => watchBluetooth(domicile, on));
  const modem = listen<Result<ModemSnapshot, SystemError>>((on) => watchModem(domicile.dbus, on));

  const link = $derived(network.current?.match({ Ok: (read) => read.link, Err: () => undefined }));
  const wifi = $derived(link?.kind === LinkKind.Wifi ? wifiIcon(link.strength) : undefined);
  const cell = $derived.by(() => {
    const found = modem.current?.match({ Ok: ({ modem }) => modem, Err: () => undefined });
    return found === undefined ? undefined : cellIcon(isRegistered(found) ? found.signal : undefined);
  });
  const bt = $derived.by(() => {
    const read = bluetooth.current?.match({ Ok: (each) => each, Err: () => undefined });
    if (read === undefined || !read.adapters.some(({ powered }) => powered)) {
      return undefined;
    }
    return read.devices.some(({ connected }) => connected) ? "\u{f00b1}" : "\u{f00af}";
  });
</script>

{#if bt !== undefined}<span aria-label="Bluetooth on">{bt}</span>{/if}
{#if wifi !== undefined}<span aria-label="Wi-Fi">{wifi}</span>{/if}
{#if cell !== undefined}<span aria-label="Cellular signal">{cell}</span>{/if}

<style>
  span {
    display: inline-flex;
    align-items: center;
    font-size: 15px;
    line-height: 1;
  }
</style>
