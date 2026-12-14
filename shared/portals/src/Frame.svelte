<!--
  A dialog's box and buttons. Cancel has the focus first, so an Enter typed
  for something else grants nothing; a dialog that gives nothing away passes
  `eager`, and its own field or the accept button has it.
-->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";

  const {
    title,
    accept,
    deny = "Cancel",
    danger = false,
    disabled = false,
    eager = false,
    onaccept,
    oncancel,
    children,
    extra,
  }: {
    title: string;
    accept: string;
    deny?: string;
    danger?: boolean;
    disabled?: boolean;
    eager?: boolean;
    onaccept: () => void;
    oncancel: () => void;
    children?: Snippet;
    /** More buttons, before Cancel. */
    extra?: Snippet;
  } = $props();

  const { windows } = useDomicile();
  let form = $state<HTMLElement | null>();

  // A page has the keyboard until the shell takes it.
  $effect(() => {
    if (form !== undefined && form !== null) {
      windows.focusShell();
      const field = form.querySelector<HTMLElement>("main input, main select");
      const button = form.querySelector<HTMLElement>(eager ? ".accept" : ".deny");
      ((eager ? field : undefined) ?? button)?.focus();
    }
  });

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!disabled) {
      onaccept();
    }
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      oncancel();
    }
  };
</script>

<div class="cover" role="dialog" aria-modal="true" aria-label={title} tabindex="-1" onkeydown={keydown}>
  <form bind:this={form} class:danger onsubmit={submit}>
    <header>{title}</header>
    {#if children !== undefined}<main>{@render children()}</main>{/if}
    <footer>
      {@render extra?.()}
      <span class="space"></span>
      <button type="button" class="deny" onclick={oncancel}>{deny}</button>
      <button type="submit" class="accept" {disabled}>{accept}</button>
    </footer>
  </form>
</div>

<style>
  .cover {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    background: var(--ui-scrim);
  }

  form {
    --accent: var(--ui-accent-normal);
    --accent-on: var(--ui-accent-on);
    display: flex;
    flex-direction: column;
    width: min(560px, calc(100cqw - 32px));
    max-height: calc(100cqh - 64px);
    border: 2px solid var(--accent);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    box-shadow: var(--ui-shadow-xl);
    overflow: hidden;
    font: 14px var(--ui-font);
    color: var(--ui-global-normal-foreground);
  }

  form.danger {
    --accent: var(--ui-status-error);
    --accent-on: var(--ui-status-error-on);
  }

  header {
    padding: 12px;
    font-weight: bold;
  }

  main {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-top: 1px solid var(--ui-global-light-background);
    overflow-y: auto;
  }

  main :global(p) {
    margin: 0;
  }

  main :global(label) {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  main :global(.note) {
    color: var(--palette-gray);
    font-size: 12px;
  }

  main :global(.bad) {
    color: var(--ui-status-error);
  }

  form :global(button),
  form :global(select),
  form :global(input:not([type="checkbox"], [type="radio"])) {
    padding: 4px 12px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  form :global(:focus-visible) {
    outline: 2px solid var(--ui-global-normal-foreground);
  }

  form :global(button:disabled) {
    opacity: 0.5;
  }

  footer {
    display: flex;
    gap: 8px;
    padding: 12px;
    border-top: 1px solid var(--ui-global-light-background);
  }

  .space {
    flex: 1;
  }

  form .accept {
    background: var(--accent);
    color: var(--accent-on);
  }
</style>
