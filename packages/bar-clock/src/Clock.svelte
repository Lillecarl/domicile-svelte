<!--
  The date over the time, in two rows that fill the bar's height but a pixel
  above and below. Not a BarItem: an item is 8px shorter than the bar.
-->
<script lang="ts">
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

<span class="clock" {title}><span class="date">{date}</span><span>{time}</span></span>

<style>
  .clock {
    --row: calc((var(--bar-height, 32px) - 2px) / 2);
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    padding: 0 8px;
    font-size: calc(var(--row) - 1px);
    line-height: var(--row);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .date {
    color: var(--bar-theme-dim, #a6adc8);
  }
</style>
