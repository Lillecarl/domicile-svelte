<!--
  The date over the time, in two rows that fill the bar's height but a pixel
  above and below. Not a BarItem: an item is 8px shorter than the bar. A
  press opens a month calendar.
-->
<script lang="ts">
  import { BarPanel, tip } from "@domicile-svelte/bar";
  import { now } from "@domicile-svelte/svelte";

  import CalendarPanel from "./CalendarPanel.svelte";

  const {
    onclose,
  }: {
    /** The calendar closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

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

  let open = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    open = false;
    onclose?.();
  };
</script>

<button
  type="button"
  class="clock"
  {@attach tip(() => title)}
  aria-expanded={open}
  bind:this={item}
  onclick={() => (open ? shut() : (open = true))}
>
  <span class="date">{date}</span><span>{time}</span>
</button>

{#if open}
  <BarPanel {item} label="Calendar" width="320px" onclose={shut}>
    <CalendarPanel today={clock.current} />
  </BarPanel>
{/if}

<style>
  /* Each row trimmed to the digits' height: a line box keeps room for
     descenders, which digits never use, and the clock sat high in it.
     The gap and the 1px on top are measured: on a 32px bar the ink then has
     3px above, 2px between and 3px below. space-evenly drew 2, 3 and 3. */
  .clock {
    display: inline-flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    align-items: center;
    height: var(--bar-height, 32px);
    padding: 1px 8px 0;
    box-sizing: border-box;
    font-size: calc(var(--bar-height, 32px) * 0.47);
    line-height: 1;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font-family: inherit;
  }

  .clock:hover {
    background: var(--bar-theme-hover, var(--ui-global-light-background));
  }

  .clock > span {
    text-box: trim-both cap alphabetic;
  }

  .date {
    color: var(--bar-theme-dim, var(--ui-global-dark-foreground));
  }
</style>
