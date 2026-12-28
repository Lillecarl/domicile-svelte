<!--
  The battery on the bar as UPower reads it. See BatteryItem.svelte.
-->
<script lang="ts">
  import { watchBattery } from "@domicile-desktop/system-battery/battery";
  import { acrossLocks, fromListening, listen, useDomicile } from "@domicile-svelte/svelte";

  import BatteryItem from "./BatteryItem.svelte";
  import { type Power, watchPower } from "./upower";

  const {
    warn = false,
  }: {
    /** Notify when the charge falls low. Set it on one item per desk. */
    warn?: boolean;
  } = $props();

  const domicile = useDomicile();
  const reading = listen(fromListening(() => watchBattery(domicile), "the battery"));
  const battery = $derived(reading.current?.match({ Some: (read) => read, None: () => undefined }));
  const power = listen(acrossLocks<Power>(domicile.session, (on) => watchPower(domicile, on)));
</script>

<BatteryItem {battery} secondsToFull={power.current?.timeToFull} devices={power.current?.devices ?? []} {warn} />
