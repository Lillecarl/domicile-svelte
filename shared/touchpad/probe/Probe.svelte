<!-- The probe's shell: the touchpad on the left, and on the right what its
     pointer acts on, each saying what it heard in a data attribute that
     scripts/touchpad-probe.py reads from a DOM snapshot. -->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";

  import Touchpad from "../src/Touchpad.svelte";

  const { pointer } = useDomicile();

  let at = $state("off");
  let clicks = $state(0);
  let drag = $state.raw<string[]>([]);

  $effect(() =>
    pointer.follow((where) => (at = where === undefined ? "off" : `${Math.round(where.x)},${Math.round(where.y)}`)),
  );
</script>

<main data-at={at}>
  <section class="pad">
    <Touchpad label="Probe touchpad" />
  </section>
  <section class="targets">
    <button data-clicks={clicks} onclick={() => (clicks += 1)}> Click me </button>
    <div
      class="drag"
      role="presentation"
      data-drag={drag.join(",")}
      onpointerdown={() => (drag = ["down"])}
      onpointermove={(event) => {
        if (event.buttons === 1 && drag.at(-1) !== "move") {
          drag = [...drag, "move"];
        }
      }}
      onpointerup={() => (drag = [...drag, "up"])}
    >
      Drag me
    </div>
  </section>
</main>

<style>
  main {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: minmax(0, 1fr);
    gap: 1rem;
    block-size: 100vh;
    padding: 1rem;
    box-sizing: border-box;
  }

  .targets {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    gap: 1rem;
    min-block-size: 0;
  }

  .drag {
    border: 1px solid var(--ui-border-normal);
  }
</style>
