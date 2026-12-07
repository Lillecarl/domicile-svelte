<!--
  Bars of CPU, memory and swap in use and of the worst pressure stall, and
  the dashboard they open. The tooltip adds the CPU's temperature. Samples all the time, so
  the dashboard opens with a history. The desktop runs no process while locked,
  which leaves a gap.
-->
<script lang="ts">
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { useDomicile, watch } from "@domicile-svelte/svelte";

  import Dashboard from "./Dashboard.svelte";
  import { format } from "./format";
  import { History } from "./history";
  import {
    type Counts,
    count,
    cpuTemperature,
    type Files,
    FILESYSTEMS,
    type Filesystem,
    parseFiles,
    parseFilesystems,
    type Sample,
    SAMPLE,
    sampleOf,
  } from "./metrics";
  import { summaryOf, worstPressure } from "./summary";

  const {
    every = 2000,
    keep = 3600,
    stalled = 25,
    onclose,
  }: {
    /** Milliseconds between samples. */
    every?: number;
    /** Seconds of samples to keep. */
    keep?: number;
    /** The percent of time stalled that fills the pressure bar. */
    stalled?: number;
    /** The keyboard came to the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const { processes, session } = useDomicile();
  const locked = watch(session, "lockchange", () => session.locked !== false);

  // svelte-ignore state_referenced_locally
  const history = new History(keep, (every / 1000) * 3);
  let version = $state(0);
  let files = $state.raw<Files>(new Map());
  let filesystems = $state.raw<readonly Filesystem[]>([]);
  let open = $state(false);
  const celsius = $derived(cpuTemperature(files));
  let latest = $state.raw<Sample>(new Map());
  const summary = $derived(summaryOf(latest));
  const worst = $derived(worstPressure(summary.pressure));
  const percent = (value: number) => `${Math.round(value)}%`;
  const ofTotal = ({ used, total }: { used: number; total: number }) =>
    `${format(used, "bytes")} of ${format(total, "bytes")}`;
  // As a meter is: warm from three quarters full, hot from nine tenths.
  type Bar = { name: string; share: number; text: string };
  const bars = $derived(
    [
      summary.cpu === undefined ? [] : [{ name: "cpu", share: summary.cpu, text: `CPU ${percent(summary.cpu)}` }],
      summary.memory === undefined
        ? []
        : [
            {
              name: "memory",
              share: (summary.memory.used / summary.memory.total) * 100,
              text: `Memory ${ofTotal(summary.memory)}`,
            },
          ],
      summary.swap === undefined
        ? []
        : [
            {
              name: "swap",
              share: (summary.swap.used / summary.swap.total) * 100,
              text: `Swap ${ofTotal(summary.swap)}`,
            },
          ],
      worst === undefined
        ? []
        : [
            {
              name: "pressure",
              share: Math.min(100, (worst[1] / stalled) * 100),
              text: `Pressure: ${[...summary.pressure].map(([what, value]) => `${what} ${percent(value)}`).join(", ")} stalled`,
            },
          ],
    ].flat() satisfies Bar[],
  );
  const title = $derived(
    [...bars.map(({ text }) => text), ...(celsius === undefined ? [] : [`CPU ${celsius}°C`])].join("\n"),
  );

  const failed = (what: string) => (error: unknown) => console.error(`could not read ${what}`, error);

  let before: Counts | undefined;
  const sample = async () => {
    const ran = await processes.run(SAMPLE);
    // Grep fails when any file does, and some always do.
    const text = ran.match({ Ok: ({ stdout }) => stdout, Err: () => "" });
    if (text !== "") {
      files = parseFiles(text);
      const now = count(files);
      latest = sampleOf(before, now);
      history.push(Date.now() / 1000, latest);
      before = now;
      version += 1;
    }
  };

  // Polled: the kernel tells nobody when a counter moves. The next waits for
  // the last, so a slow one never piles up.
  const poll = (read: () => Promise<void>, ms: number, what: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const step = async () => {
      await read().catch(failed(what));
      if (!stopped) {
        timer = setTimeout(() => void step(), ms);
      }
    };
    void step();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  };

  $effect(() => (locked.current ? undefined : poll(sample, every, "the counters")));

  $effect(() => {
    if (open) {
      return poll(
        async () => {
          const ran = await processes.run(FILESYSTEMS);
          filesystems = ran.match({ Ok: ({ stdout }) => parseFilesystems(stdout), Err: () => filesystems });
        },
        30_000,
        "the filesystems",
      );
    }
  });

  $effect(() => {
    if (locked.current) {
      open = false;
    }
  });

  const shut = () => {
    open = false;
    onclose?.();
  };
  /** Open the dashboard, or close it. */
  export const toggle = () => {
    if (open) {
      shut();
    } else {
      open = true;
    }
  };

  let item = $state<HTMLElement>();
</script>

<span class="monitor" bind:this={item}>
  <!-- A tip, not a title: the text changes with each sample, and a browser
       closes and reopens its tooltip for each change. -->
  <BarItem tip={title || "System monitor"} onclick={toggle}>
    <span class="bars" aria-hidden="true">
      {#each bars as { name, share } (name)}
        <span class="bar {name}" class:warm={share >= 75} class:hot={share >= 90}>
          <span class="fill" style:height="{Math.max(0, Math.min(100, share))}%"></span>
        </span>
      {/each}
    </span>
  </BarItem>
</span>

{#if open}
  <BarPanel {item} label="System monitor" width="1400px" atEdge onclose={shut}>
    <div class="dashboard">
      <Dashboard {history} {version} {files} {filesystems} />
    </div>
  </BarPanel>
{/if}

<style>
  .monitor {
    display: inline-flex;
  }

  .bars {
    display: inline-flex;
    gap: 2px;
    align-items: stretch;
    height: 18px;
    vertical-align: middle;
  }

  .bar {
    position: relative;
    width: 5px;
    border-radius: 2px;
    background: var(--ui-global-light-background);
    overflow: hidden;
  }

  .fill {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    background: var(--fill);
  }

  .cpu {
    --fill: var(--palette-blue);
  }

  .memory {
    --fill: var(--palette-green);
  }

  .swap {
    --fill: var(--palette-magenta);
  }

  .pressure {
    --fill: var(--palette-orange);
  }

  .bar.warm {
    --fill: var(--palette-yellow);
  }

  .bar.hot {
    --fill: var(--palette-red);
  }

  .dashboard {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
</style>
