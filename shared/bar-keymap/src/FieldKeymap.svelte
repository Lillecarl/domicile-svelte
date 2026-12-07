<!--
  The keymap under a passphrase field, for the lock screen and the greeter,
  where the bar cannot be reached. A click switches to the next without taking
  the focus from the field. Hidden while the config lists one keymap or none.
-->
<script lang="ts">
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";

  import { nextKeymap } from "./switch";

  const {
    chord,
  }: {
    /**
     * A chord that switches too, grabbed here. Leave it out where the desk
     * binds one already: the engine fires a grabbed chord from the page's own
     * keys, so the lock screen hears the desk's, and a second grab would
     * switch twice.
     */
    chord?: string;
  } = $props();

  const { keyboard } = useDomicile();
  const keymaps = listen(fromListening(() => keyboard.keymaps(), "the keymaps"));
  const listed = $derived(keymaps.current?.keymaps ?? []);
  const active = $derived(listed.find((keymap) => keymap.name === keymaps.current?.active));

  $effect(() => {
    if (chord === undefined) {
      return;
    }
    const grabbed = chord;
    try {
      keyboard.grab(grabbed);
    } catch (error) {
      console.error("could not grab", grabbed, error);
      return;
    }
    const stop = keyboard.on("shortcut", (heard) => {
      if (heard.chord === grabbed) {
        nextKeymap(keyboard);
      }
    });
    return () => {
      stop();
      keyboard.ungrab(grabbed);
    };
  });
</script>

{#if listed.length > 1 && active !== undefined}
  <!-- mousedown would move the focus to the button; the field keeps it. -->
  <button
    type="button"
    data-solid
    title={active.description}
    onmousedown={(event) => event.preventDefault()}
    onclick={() => nextKeymap(keyboard)}
  >
    ⌨ {active.name}
  </button>
{/if}

<style>
  button {
    padding: 4px 12px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 8px;
    background: transparent;
    color: var(--ui-global-dark-foreground);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }

  button:hover {
    color: var(--ui-global-normal-foreground);
  }
</style>
