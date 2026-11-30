<!-- The date over the time, in two rows that fit the bar's height. -->
<script lang="ts">
  import { BarItem } from "@domicile-svelte/bar";
  import { now } from "@domicile-svelte/svelte";

  const clock = now();
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = $derived.by(() => {
    const t = clock.current;
    return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  });
  const time = $derived.by(() => {
    const t = clock.current;
    return `${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
  });
  const title = $derived(clock.current.toLocaleDateString(undefined, { dateStyle: "full" }));
</script>

<BarItem {title}>
  <span class="clock"><span class="date">{date}</span><span>{time}</span></span>
</BarItem>

<style>
  /* Two rows in the item's height, the bar's less 8px. */
  .clock {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    font-size: 11px;
    line-height: calc((var(--bar-height, 32px) - 8px) / 2);
    font-variant-numeric: tabular-nums;
  }

  .date {
    color: var(--bar-theme-dim, #a6adc8);
  }
</style>
