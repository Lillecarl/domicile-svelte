<!-- Every app, pulled up from the bottom edge. `pull` is how far it is up,
     from 0 (gone) to 1 (open); a finger moves it either way, and it settles
     at either end. The sheet holds the search and unmounts at 0: a lazy
     `$derived` reset on "closed" misses a close that nothing read
     (Drawer.svelte.test.ts). -->
<script lang="ts">
  import { tick } from "svelte";
  import type { ComponentProps } from "svelte";

  import DrawerSheet from "./DrawerSheet.svelte";

  const props: ComponentProps<typeof DrawerSheet> = $props();

  let sheet = $state<ReturnType<typeof DrawerSheet>>();

  /** Open it with the search field focused, so the keyboard comes up. */
  export const search = async () => {
    await tick();
    sheet?.search();
  };
</script>

{#if props.pull > 0}
  <DrawerSheet bind:this={sheet} {...props} />
{/if}
