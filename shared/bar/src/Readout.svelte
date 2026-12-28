<!--
  A number that changes in place, such as a percent: as wide as its widest
  text, so the item around it keeps its width, and centred in that width.
  The widest text sits in the same grid cell, hidden.
-->
<script lang="ts">
  const { text, widest = "100%" }: { text: string; widest?: string } = $props();
</script>

<span class="readout"><span class="widest" aria-hidden="true">{widest}</span><span>{text}</span></span>

<style>
  .readout {
    display: inline-grid;
    justify-items: center;
    font-variant-numeric: tabular-nums;
  }

  .readout > span {
    grid-area: 1 / 1;
  }

  .widest {
    visibility: hidden;
  }
</style>
