<!-- plugd's rows in the battery panel: what the battery and the charger do. -->
<script lang="ts">
  import { type PowerDetails, rowsOf } from "./plugd";

  const { details }: { details: PowerDetails } = $props();
</script>

<dl class="details">
  {#each rowsOf(details) as [label, value] (label)}
    <dt>{label}</dt>
    <dd>{value}</dd>
  {/each}
</dl>

<style>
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
