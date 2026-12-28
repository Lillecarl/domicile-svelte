<!--
  The battery on the bar as plugd reads it: its estimate, whether it charges,
  rests on the charger or supplies power, and its rows in the panel. Other devices' batteries still
  come from UPower. See bar-battery's BatteryItem.svelte.
-->
<script lang="ts">
  import BatteryItem from "@domicile-svelte/bar-battery/item";
  import { type Power, watchPower } from "@domicile-svelte/bar-battery/upower";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";

  import { batteryOf, flowOf, type PowerDetails, watchPlugd } from "./plugd";
  import PlugdDetails from "./PlugdDetails.svelte";

  const {
    warn = false,
  }: {
    /** Notify when the charge falls low. Set it on one item per desk. */
    warn?: boolean;
  } = $props();

  const domicile = useDomicile();
  const plugd = listen(acrossLocks<PowerDetails>(domicile.session, (on) => watchPlugd(domicile, on)));
  const power = listen(acrossLocks<Power>(domicile.session, (on) => watchPower(domicile, on)));
  const reading = $derived(plugd.current);
</script>

<BatteryItem
  battery={reading === undefined ? undefined : batteryOf(reading)}
  secondsToFull={undefined}
  devices={power.current?.devices ?? []}
  {warn}
  flow={reading === undefined ? undefined : flowOf(reading)}
>
  {#snippet details()}
    {#if reading !== undefined}
      <PlugdDetails details={reading} />
    {/if}
  {/snippet}
</BatteryItem>
