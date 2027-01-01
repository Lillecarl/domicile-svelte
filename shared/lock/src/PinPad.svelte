<!-- A PIN pad: the digits, Erase and Enter. The lock screen and the phone's
     greeter both draw it, so a PIN is typed the same way on both. -->
<script lang="ts" module>
  export const PAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "erase", "0", "enter"] as const;
  export type PadKey = (typeof PAD)[number];
</script>

<script lang="ts">
  import { mdBackspace, mdKeyboardReturn } from "@domicile-svelte/theme/glyphs";

  const { onkey, enterLabel = "Unlock" }: { onkey: (key: PadKey) => void; enterLabel?: string } = $props();

  /**
   * The key's touch ends without a click. One that closes the pad would give
   * it to whatever is under the finger then. On the key itself, not `ontouchend`:
   * Svelte listens for that at the root, which a key that is gone never reaches.
   */
  const noTap = (key: HTMLElement) => {
    key.addEventListener("touchend", (event) => {
      if (event.cancelable) {
        event.preventDefault();
      }
    });
  };
</script>

<div class="pad fixed-text" role="group" aria-label="PIN" data-solid>
  {#each PAD as key (key)}
    <!-- A finger's key counts as it lands: a touch gives no click when it
         lasts, or when the other thumb is still down. Presses take no focus:
         the field keeps it. A click without a pointer is a keyboard's or a
         screen reader's. -->
    <button
      type="button"
      aria-label={key === "erase" ? "Erase" : key === "enter" ? enterLabel : key}
      onpointerdown={(event) => {
        event.preventDefault();
        if (event.button === 0) {
          onkey(key);
        }
      }}
      {@attach noTap}
      onclick={(event) => {
        if (event.detail === 0) {
          onkey(key);
        }
      }}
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
