<!-- A quick setting that is on or off: a round button, lit while on. -->
<script lang="ts">
  const {
    on,
    label,
    icon,
    ontoggle,
  }: {
    /** Whether the setting is on. */
    on: boolean;
    /** What it is, read aloud. */
    label: string;
    /** The glyph for how it is now. */
    icon: string;
    /** A press on it. */
    ontoggle: () => void;
  } = $props();
</script>

<button class={{ on }} type="button" aria-pressed={on} aria-label={label} onclick={ontoggle}>{icon}</button>

<style>
  button {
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
