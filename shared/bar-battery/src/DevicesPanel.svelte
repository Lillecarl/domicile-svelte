<!--
  The battery panel: the machine's own battery, then each other device that
  reports a charge, such as a mouse or a headset.
-->
<script lang="ts">
  import type { Battery } from "@domicile-desktop/system-battery/battery";

  import { iconOf, labelOf } from "./battery";
  import type { Device } from "./devices";
  import { type PowerDetails, rowsOf } from "./plugd";

  const {
    battery,
    secondsToFull,
    devices,
    details,
  }: {
    battery: Battery | undefined;
    secondsToFull: number | undefined;
    devices: readonly Device[];
    /** plugd's charger and USB PD numbers, where plugd runs. */
    details?: PowerDetails | undefined;
  } = $props();
</script>

{#if battery !== undefined}
  <p class="own"><span class="icon" aria-hidden="true">{iconOf(battery)}</span>{labelOf(battery, secondsToFull)}</p>
{/if}
{#if details !== undefined}
  <dl class="details">
    {#each rowsOf(details) as [label, value] (label)}
      <dt>{label}</dt>
      <dd>{value}</dd>
    {/each}
  </dl>
{/if}
{#if devices.length > 0}
  <h2>Devices</h2>
  <ul>
    {#each devices as device (device.path)}
      <li>
        <span class="icon" aria-hidden="true">{device.icon}</span>
        <span class="name" title={device.kind}>{device.name}</span>
        <meter min="0" max="100" low="16" optimum="100" value={device.percent} aria-label="{device.name} charge"
        ></meter>
        <span class="percent">{device.percent}%{device.charging ? ", charging" : ""}</span>
      </li>
    {/each}
  </ul>
{:else}
  <p class="none">No other devices report a charge.</p>
{/if}

<style>
  p {
    margin: 0;
  }

  .own {
    display: flex;
    align-items: center;
    margin-bottom: 10px;
    font-weight: bold;
  }

  h2 {
    margin: 0 0 6px;
    color: var(--ui-global-dark-foreground);
    font-size: inherit;
    font-weight: normal;
  }

  ul {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 4em auto;
    gap: 6px 8px;
    align-items: center;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* A subgrid, not display: contents, which drops the list item from the accessibility tree in some engines. */
  li {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
  }

  .icon {
    width: 1.5em;
    color: var(--ui-accent-normal);
    font-size: 16px;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  meter {
    width: 100%;
  }

  .percent {
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .none {
    color: var(--ui-global-dark-foreground);
  }

  .details {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 4px 12px;
    margin: 0 0 12px;
  }

  dt {
    color: var(--ui-global-dark-foreground);
  }

  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
</style>
