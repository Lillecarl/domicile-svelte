<!--
  The battery on the lock screen as plugd reads it. The engine's lock list
  lets plugd's power reads through, so it stays current while locked.
-->
<script lang="ts">
  import LockBatteryView from "@domicile-svelte/bar-battery/lock-view";
  import { useRetained } from "@domicile-svelte/svelte";

  import { batteryOf, flowOf } from "./plugd";
  import { plugdPower } from "./plugd-power";

  const plugd = useRetained(plugdPower);
</script>

<LockBatteryView
  battery={plugd.current === undefined ? undefined : batteryOf(plugd.current)}
  flow={plugd.current === undefined ? undefined : flowOf(plugd.current)}
/>
