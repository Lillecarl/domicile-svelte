<!-- Keeps the screens on while it is pressed, and names what else does. -->
<script lang="ts">
  import { BarItem } from "@domicile-svelte/bar";
  import { fromListening, listen, useDomicile, useRetained } from "@domicile-svelte/svelte";
  import { faEye, faEyeSlash } from "@domicile-svelte/theme/glyphs";
  import { stayAwake } from "./stay-awake.svelte";

  const { onclicked }: { onclicked?: () => void } = $props();

  const { session } = useDomicile();
  const awake = useRetained(stayAwake);
  // The compositor's name for a hold the shell took.
  const SHELL = "domicile";
  const holders = listen(fromListening(() => session.idleHolds(), "what holds the desk awake"));
  const others = $derived((holders.current ?? []).filter((holder) => holder !== SHELL));

  const on = $derived(awake.on);

  const label = $derived(
    [
      on ? "Kept awake" : "The screens may turn off",
      ...(others.length === 0 ? [] : [`held by ${others.join(", ")}`]),
    ].join(", "),
  );
</script>

<BarItem
  title={label}
  pressed={on}
  onclick={() => {
    awake.toggle();
    onclicked?.();
  }}
>
  <span class={{ on, held: others.length > 0 }} role="img" aria-label={label}>{on ? faEye : faEyeSlash}</span>
</BarItem>

<style>
  .held {
    color: var(--ui-status-warning);
  }

  .on {
    color: var(--ui-status-success);
  }
</style>
