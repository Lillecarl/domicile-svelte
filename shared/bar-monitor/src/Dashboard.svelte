<!-- Meters of what is now, and a chart of everything sampled. -->
<script lang="ts">
  import css from "uplot/dist/uPlot.min.css?inline";

  import { duration, format } from "./format";
  import type { History, Track } from "./history";
  import Meter from "./Meter.svelte";
  import {
    type Chart,
    CORES,
    type Files,
    type Filesystem,
    FREQUENCY,
    FULL,
    inOrder,
    MEMORY,
    SOME,
    SWAP,
    TASKS,
  } from "./metrics";
  import Plot from "./Plot.svelte";

  const {
    history,
    version,
    files,
    filesystems,
  }: {
    history: History;
    /** Grows with each sample: the history is changed in place. */
    version: number;
    files: Files;
    filesystems: readonly Filesystem[];
  } = $props();

  // Domicile's document has no <link> for a stylesheet.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  $effect(() => {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
    };
  });

  const SECTIONS: readonly Chart["section"][] = [
    "CPU",
    "Memory",
    "Pressure",
    "GPU",
    "Disks",
    "Network",
    "System",
    "Sensors",
  ];
  const SPANS = [
    { label: "2 min", seconds: 120 },
    { label: "10 min", seconds: 600 },
    { label: "1 h", seconds: 3600 },
  ];
  let span = $state(600);

  const start = $derived.by(() => {
    void version;
    return history.since(span);
  });
  // Every chart in one grid, section by section: a short section leaves no
  // empty row. Each chart names its section in its caption.
  const tracks = $derived.by(() => {
    void version;
    return SECTIONS.flatMap((name) =>
      [...history.tracks.values()]
        .filter(({ chart }) => chart.section === name)
        .sort((one, other) => inOrder(one.chart, other.chart)),
    );
  });

  const newest = (id: string): Map<string, number> => {
    void version;
    const track = history.tracks.get(id);
    return new Map(
      [...(track?.columns ?? [])].flatMap(([name, column]) => {
        const value = column.at(-1);
        return value === null || value === undefined ? [] : [[name, value] as const];
      }),
    );
  };
  const cores = $derived(newest(CORES.id));
  const frequencies = $derived(newest(FREQUENCY.id));
  const filled = (id: string, parts: readonly string[]) => {
    const values = newest(id);
    return { used: parts.reduce((sum, part) => sum + (values.get(part) ?? 0), 0), of: maximum(id) };
  };
  const maximum = (id: string): number => {
    const track: Track | undefined = history.tracks.get(id);
    return track?.chart.max ?? 0;
  };
  const memory = $derived(filled(MEMORY.id, ["used", "shared"]));
  const swap = $derived(filled(SWAP.id, ["used"]));
  // The share of time some tasks, and every task, stalled on each resource.
  const someStalled = $derived(newest(SOME.id));
  const fullStalled = $derived(newest(FULL.id));
  const ofBytes = ({ used, of }: { used: number; of: number }) => `${format(used, "bytes")} of ${format(of, "bytes")}`;

  const line = (path: string) => files.get(path)?.[0] ?? "";
  const facts = $derived([
    line("/proc/sys/kernel/hostname"),
    `Linux ${line("/proc/sys/kernel/osrelease")}`,
    `up ${duration(Number.parseFloat(line("/proc/uptime")) || 0)}`,
    `load ${line("/proc/loadavg").split(" ").slice(0, 3).join(" ")}`,
    `${newest(TASKS.id).get("threads") ?? 0} threads`,
  ]);
</script>

<header>
  <span class="facts">{facts.join(" · ")}</span>
  {#each SPANS as { label, seconds } (seconds)}
    <button
      type="button"
      class={{ chosen: span === seconds }}
      aria-pressed={span === seconds}
      onclick={() => (span = seconds)}
    >
      {label}
    </button>
  {/each}
</header>

<div class="meters">
  {#each cores as [core, percent] (core)}
    {const hertz = $derived(frequencies.get(core))}
    <Meter
      label={core}
      value={percent}
      of={100}
      text={`${percent.toFixed(0).padStart(3)}%${hertz === undefined ? "" : ` ${(hertz / 1e9).toFixed(2)} GHz`}`}
    />
  {/each}
</div>
<div class="meters wide">
  {#if memory.of > 0}<Meter label="Memory" value={memory.used} of={memory.of} text={ofBytes(memory)} />{/if}
  {#if swap.of > 0}<Meter label="Swap" value={swap.used} of={swap.of} text={ofBytes(swap)} />{/if}
  {#each filesystems as { source, target, used, size } (source)}
    <Meter label={target} value={used} of={size} text={ofBytes({ used, of: size })} />
  {/each}
</div>

{#if someStalled.size > 0}
  <div class="meters wide">
    {#each someStalled as [resource, some] (resource)}
      {const full = $derived(fullStalled.get(resource))}
      <Meter
        label={`${resource} stall`}
        value={some}
        of={100}
        text={`${format(some, "percent")} some${full === undefined ? "" : ` · ${format(full, "percent")} full`}`}
      />
    {/each}
  </div>
{/if}

<div class="charts">
  {#each tracks as track (track.chart.id)}
    <Plot {track} times={history.times} {start} {version} />
  {/each}
</div>

<style>
  header {
    position: sticky;
    top: -12px;
    z-index: 1;
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 4px 0;
    background: var(--ui-global-dark-background);
  }

  .facts {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    padding: 3px 10px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  button.chosen {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .meters {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 4px 20px;
  }

  .wide {
    grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  }

  .charts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(400px, 100%), 1fr));
    gap: 8px;
  }
</style>
