<!--
  The PipeWire graph in a window of the strip, as Helvum and qpwgraph draw it:
  what gives sound on the left, what takes it on the right, the rest between,
  and a wire for each link from an output port to an input port. Read only for
  now. Ctrl+W closes it.
-->
<script lang="ts">
  import { offsetIn, rectOf, useDomicile } from "@domicile-svelte/svelte";
  import { tick, untrack } from "svelte";

  import { Carries, Column, type Graph, type Node } from "./graph";
  import { type Seen, watchGraph } from "./watch";

  const {
    active,
    ontitle,
    onclose,
    onfocus,
  }: {
    /** Whether it has the keyboard. */
    active: boolean;
    ontitle: (title: string) => void;
    onclose: () => void;
    onfocus: () => void;
  } = $props();

  const { processes } = useDomicile();

  let root = $state<HTMLElement>();
  let canvas = $state<HTMLElement>();
  let seen = $state.raw<Seen>();
  const graph = $derived<Graph>(seen !== undefined && "graph" in seen ? seen.graph : { nodes: [], links: [] });
  const problem = $derived(seen !== undefined && "problem" in seen ? seen.problem : undefined);

  const columns = $derived(
    [Column.Gives, Column.Both, Column.Takes].map((column) => ({
      column,
      nodes: graph.nodes.filter((node) => node.column === column),
    })),
  );
  const carried = $derived(
    new Map(
      graph.nodes.flatMap(({ inputs, outputs }) => [...inputs, ...outputs]).map((port) => [port.id, port.carries]),
    ),
  );

  untrack(() => ontitle("Patchbay"));

  $effect(() => watchGraph(processes, (next) => (seen = next)));

  $effect(() => {
    if (active) void tick().then(() => root?.focus({ preventScroll: true }));
  });

  // Where each port's dot is, in the canvas's own pixels, measured after the
  // nodes are laid out and again whenever the canvas changes size.
  type Point = { x: number; y: number };
  let dots = $state.raw<ReadonlyMap<number, Point>>(new Map());
  let size = $state({ width: 0, height: 0 });

  const measure = () => {
    if (canvas === undefined) return;
    const origin = rectOf(canvas);
    const next = new Map<number, Point>();
    for (const dot of canvas.querySelectorAll<HTMLElement>("[data-port]")) {
      const box = offsetIn(origin, rectOf(dot));
      next.set(Number(dot.dataset.port), { x: box.left + box.width / 2, y: box.top + box.height / 2 });
    }
    dots = next;
    size = { width: canvas.scrollWidth, height: canvas.scrollHeight };
  };

  $effect(() => {
    void graph;
    void tick().then(measure);
  });

  $effect(() => {
    if (canvas === undefined) return;
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  });

  /** A wire leaves an output rightwards and enters an input from the left, so it bends even when it runs back. */
  const wire = (from: Point, to: Point): string => {
    const bend = Math.max(40, Math.abs(to.x - from.x) / 2);
    return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
  };

  const subtitle = (node: Node) => [node.mediaClass, node.name].filter((part) => part !== "").join(" · ");

  const keydown = (event: KeyboardEvent) => {
    if (event.key === "w" && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
      event.preventDefault();
      onclose();
    }
  };
</script>

<!-- The window takes the keyboard, as a file browser's list does. --><!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="patchbay"
  role="application"
  aria-label="Patchbay"
  bind:this={root}
  tabindex="0"
  onfocusin={onfocus}
  onpointerdown={onfocus}
  onkeydown={keydown}
>
  <header>
    <span class="title">Patchbay</span>
    <span class="counts">{graph.nodes.length} nodes · {graph.links.length} links</span>
    {#if problem !== undefined}<span class="problem">{problem}</span>{/if}
  </header>
  <div class="scroll">
    <div class="canvas" bind:this={canvas}>
      {#each columns as { column, nodes } (column)}
        <div class="column">
          {#each nodes as node (node.id)}
            <section class="node" title={subtitle(node)}>
              <h2>{node.title}</h2>
              <p>{subtitle(node)}</p>
              <div class="ports">
                <ul class="inputs">
                  {#each node.inputs as port (port.id)}
                    <li class={port.carries} title={port.name}>
                      <span class="dot" data-port={port.id} aria-hidden="true"></span><span class="label">
                        {port.name}
                      </span>
                    </li>
                  {/each}
                </ul>
                <ul class="outputs">
                  {#each node.outputs as port (port.id)}
                    <li class={[port.carries, { monitor: port.monitor }]} title={port.name}>
                      <span class="label">{port.name}</span><span class="dot" data-port={port.id} aria-hidden="true"
                      ></span>
                    </li>
                  {/each}
                </ul>
              </div>
            </section>
          {/each}
        </div>
      {/each}
      <svg class="wires" width={size.width} height={size.height} aria-hidden="true">
        {#each graph.links as link (link.id)}
          {const from = $derived(dots.get(link.output))}
          {const to = $derived(dots.get(link.input))}
          {#if from !== undefined && to !== undefined}
            <path class={[carried.get(link.output) ?? Carries.Other, { paused: !link.active }]} d={wire(from, to)} />
          {/if}
        {/each}
      </svg>
    </div>
    {#if graph.nodes.length === 0 && problem === undefined}
      <p class="empty">Reading the PipeWire graph…</p>
    {/if}
  </div>
</div>

<style>
  .patchbay {
    --audio: var(--palette-blue);
    --midi: var(--palette-red);
    --video: var(--palette-green);
    --other: var(--palette-gray);
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: 8px;
    outline: none;
    background: var(--ui-global-normal-background);
    color: var(--ui-global-normal-foreground);
    font: var(--ui-text) var(--ui-font);
  }

  .patchbay:focus-visible {
    outline: 2px solid var(--ui-accent-normal);
    outline-offset: -2px;
  }

  header {
    display: flex;
    flex: none;
    gap: 12px;
    align-items: baseline;
    padding: 6px 10px;
    border-bottom: 1px solid var(--ui-global-light-background);
  }

  .title {
    font-weight: bold;
  }

  .counts {
    color: var(--ui-global-dark-foreground);
  }

  .problem {
    color: var(--ui-status-warning);
  }

  .scroll {
    flex: 1;
    overflow: auto;
  }

  .canvas {
    position: relative;
    display: flex;
    gap: 120px;
    align-items: flex-start;
    width: max-content;
    min-width: 100%;
    box-sizing: border-box;
    padding: 16px;
  }

  .column {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 260px;
  }

  .node {
    position: relative;
    z-index: 2;
    padding: 6px 0;
    border: 1px solid var(--ui-border-normal);
    border-radius: 8px;
    background: var(--ui-global-dark-background);
  }

  h2 {
    margin: 0;
    padding: 0 10px;
    overflow: hidden;
    font-size: inherit;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node > p {
    margin: 0 0 4px;
    padding: 0 10px;
    overflow: hidden;
    color: var(--ui-muted-foreground);
    font-size: var(--ui-text-small);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ports {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }

  ul {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .outputs {
    align-items: flex-end;
  }

  li {
    display: flex;
    gap: 6px;
    align-items: center;
    max-width: 100%;
    font-size: var(--ui-text-small);
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dot {
    flex: none;
  }

  li.monitor {
    color: var(--ui-muted-foreground);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--other);
  }

  .inputs .dot {
    margin-left: -4px;
  }

  .outputs .dot {
    margin-right: -4px;
  }

  .audio .dot {
    background: var(--audio);
  }

  .midi .dot {
    background: var(--midi);
  }

  .video .dot {
    background: var(--video);
  }

  .wires {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 1;
    pointer-events: none;
    overflow: visible;
  }

  path {
    fill: none;
    stroke: var(--other);
    stroke-width: 2;
  }

  path.audio {
    stroke: var(--audio);
  }

  path.midi {
    stroke: var(--midi);
  }

  path.video {
    stroke: var(--video);
  }

  path.paused {
    stroke-dasharray: 4 4;
    opacity: 0.5;
  }

  .empty {
    padding: 16px;
    color: var(--ui-global-dark-foreground);
  }
</style>
