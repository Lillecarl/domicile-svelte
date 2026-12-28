<!--
  The battery on the lock screen as UPower reads it. The lock lets UPower's
  reads through, so it stays current while locked. See LockBatteryView.svelte.
-->
<script lang="ts">
  import { watchBattery } from "@domicile-desktop/system-battery/battery";
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";

  import LockBatteryView from "./LockBatteryView.svelte";

  const domicile = useDomicile();
  const reading = listen(fromListening(() => watchBattery(domicile), "the battery"));
  const battery = $derived(reading.current?.match({ Some: (read) => read, None: () => undefined }));
</script>

<LockBatteryView {battery} />
