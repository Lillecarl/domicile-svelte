<!--
  A dialog over the whole desk: a scrim, and a card in its middle. Mount it
  while open. It holds the keyboard while mounted and asks to cancel on
  Escape and on a phone's Back; other keys go to `onkeydown`.

  It is the one keyboard claim of what it holds. Svelte attaches a child
  before its parent, so a claim inside the card would sit under this one and
  lose the keys to it: say where they land with `focus` instead. It runs
  after the content mounted, so it can look the element up in `card`.
-->
<script lang="ts">
  import { useBack, useKeyboard } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";

  const {
    label,
    width,
    height,
    maxHeight = "100cqh",
    danger = false,
    focus = (card) => card.focus(),
    oncancel,
    onkeydown,
    children,
  }: {
    label: string;
    /** A CSS width, at most the screen's less a margin each side. */
    width: string;
    /** A CSS height that does not follow the content; at most the screen's less a margin. */
    height?: string;
    /** A CSS height the content may grow to; at most the screen's less a margin. */
    maxHeight?: string;
    /** Red, for a question whose yes costs something, such as showing the screen. */
    danger?: boolean;
    /** Give the keys to the element that takes them. The card itself by default. */
    focus?: (card: HTMLElement) => void;
    oncancel: () => void;
    /** Keys other than Escape. */
    onkeydown?: (event: KeyboardEvent) => void;
    children: Snippet;
  } = $props();

  const keyboard = useKeyboard();
  const back = useBack();

  const keydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      oncancel();
    } else {
      onkeydown?.(event);
    }
  };
</script>

<div class="cover">
  <div
    class={["card", { danger }]}
    role="dialog"
    aria-modal="true"
    aria-label={label}
    tabindex="-1"
    style:--width={width}
    style:height={height === undefined ? undefined : `min(${height}, calc(100cqh - 64px))`}
    style:--max-height={maxHeight}
    {@attach keyboard.focusing(focus)}
    {@attach back?.covering(() => oncancel())}
    onkeydown={keydown}
  >
    {@render children()}
  </div>
</div>

<style>
  .cover {
    position: fixed;
    inset: 0;
    z-index: var(--layer-dialog);
    display: grid;
    place-items: center;
    background: var(--ui-scrim);
  }

  .card {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: min(calc(var(--width) * var(--ui-text-scale)), calc(100cqw - 32px));
    max-height: min(var(--max-height), calc(100cqh - 64px));
    border: 2px solid var(--ui-accent-normal);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    box-shadow: var(--ui-shadow-xl);
    overflow: hidden;
    outline: none;
    font: var(--ui-text) var(--ui-font);
    color: var(--ui-global-normal-foreground);
  }

  .danger {
    border-color: var(--ui-status-error);
  }
</style>
