<!--
  A dialog's box and buttons. Cancel has the focus first, so an Enter typed
  for something else grants nothing; a dialog that gives nothing away passes
  `eager`, and its own field or the accept button has it.
-->
<script lang="ts">
  import Modal from "@domicile-svelte/theme/modal";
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

  // Eager: its first field; otherwise the button that answers no.
  const focusFirst = (card: HTMLElement) => {
    const field = card.querySelector<HTMLElement>("main input, main select");
    const button = card.querySelector<HTMLElement>(eager ? ".accept" : ".deny");
    ((eager ? field : undefined) ?? button)?.focus();
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!disabled) {
      onaccept();
    }
  };
</script>

<Modal label={title} width="560px" {danger} focus={focusFirst} {oncancel}>
  <form class={{ danger }} onsubmit={submit}>
    <header>{title}</header>
    {#if children !== undefined}<main>{@render children()}</main>{/if}
    <footer>
      {@render extra?.()}
      <span class="space"></span>
      <button type="button" class="deny" onclick={oncancel}>{deny}</button>
      <button type="submit" class="accept" {disabled}>{accept}</button>
    </footer>
  </form>
</Modal>

<style>
  form {
    --accent: var(--ui-accent-normal);
    --accent-on: var(--ui-accent-on);
    display: flex;
    flex-direction: column;
    min-height: 0;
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
    color: var(--ui-muted-foreground);
    font-size: var(--ui-text-small);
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
