<!-- A PIN pad: the digits, Erase and Enter. The lock screen and the phone's
     greeter both draw it, so a PIN is typed the same way on both. -->
<script lang="ts" module>
  export const PAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "erase", "0", "enter"] as const;
  export type PadKey = (typeof PAD)[number];
</script>

<script lang="ts">
  import { mdBackspace, mdKeyboardReturn } from "@domicile-svelte/theme/glyphs";

  const { onkey, enterLabel = "Unlock" }: { onkey: (key: PadKey) => void; enterLabel?: string } = $props();
</script>

<div class="pad" role="group" aria-label="PIN" data-solid>
  {#each PAD as key (key)}
    <!-- Presses take no focus: the field keeps it. -->
    <button
      type="button"
      aria-label={key === "erase" ? "Erase" : key === "enter" ? enterLabel : key}
      onpointerdown={(event) => event.preventDefault()}
      onclick={() => onkey(key)}
    >
      {key === "erase" ? mdBackspace : key === "enter" ? mdKeyboardReturn : key}
    </button>
  {/each}
</div>

<style>
  .pad {
    display: grid;
    grid-template-columns: repeat(3, 72px);
    gap: 12px;
    font-family: var(--ui-font);
  }

  button {
    height: 72px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    font-size: var(--ui-text-display);
  }

  button:active {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }
</style>
