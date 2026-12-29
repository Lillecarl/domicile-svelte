<!-- Do not disturb, from quick settings: no heads-up notifications but
     critical ones, and feedbackd silent, calls' rings included, until it is
     pressed again. -->
<script lang="ts">
  import { faBell, faBellSlash } from "@domicile-svelte/theme/glyphs";

  const { on, ontoggle }: { on: boolean; ontoggle: () => void } = $props();
</script>

<button class={["quiet", { on }]} type="button" aria-pressed={on} aria-label="Do not disturb" onclick={ontoggle}>
  {on ? faBellSlash : faBell}
</button>

<style>
  .quiet {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-icon);
  }

  .on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }
</style>
