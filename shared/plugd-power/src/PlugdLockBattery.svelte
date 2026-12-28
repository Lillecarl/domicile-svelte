<!--
  The battery on the lock screen as plugd reads it. The engine's lock list
  lets plugd's power reads through, so it stays current while locked.
-->
<script lang="ts">
  import LockBatteryView from "@domicile-svelte/bar-battery/lock-view";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";

  import { batteryOf, flowOf, type PowerDetails, watchPlugd } from "./plugd";

  const domicile = useDomicile();
  const plugd = listen(acrossLocks<PowerDetails>(domicile.session, (on) => watchPlugd(domicile, on)));
</script>

<LockBatteryView
  battery={plugd.current === undefined ? undefined : batteryOf(plugd.current)}
  flow={plugd.current === undefined ? undefined : flowOf(plugd.current)}
/>
