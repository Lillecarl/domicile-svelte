<!--
  What came while the phone was locked, under the lock screen's small clock:
  one card each, with as much in it as Settings lets a locked phone show. A
  card with a text opens on a tap. Nothing here is pressed through to its app:
  a locked desk refuses that. No card takes the focus from the passphrase field.
-->
<script lang="ts">
  import { ago } from "@domicile-svelte/bar-notifications/toasting";
  import { now } from "@domicile-svelte/svelte";

  import type { LockCard } from "./lock-notices";

  const {
    cards,
    iconOf,
  }: {
    cards: readonly LockCard[];
    /** The app's own icon. Never the notification's, which can be a picture sent in it. */
    iconOf: (app: string) => string | undefined;
  } = $props();

  const clock = now(30_000);
  let opened = $state.raw<ReadonlySet<string>>(new Set());
  const toggle = (key: string) => {
    const next = new Set(opened);
    if (!next.delete(key)) next.add(key);
    opened = next;
  };
  const keepFocus = (event: PointerEvent) => event.preventDefault();
</script>

{#snippet words(card: LockCard)}
  {const icon = $derived(iconOf(card.app))}
  {#if icon !== undefined}<img src={icon} alt="" />{/if}
  <span class="words">
    <span class="from">
      {card.app === "" ? "An app" : card.app}{card.count > 1 ? ` · ${card.count.toString()} new` : ""} · {ago(
        card.time,
        clock.current,
      )}
    </span>
    {#if card.title !== undefined}<span class="title">{card.title}</span>{/if}
    {#if card.text !== undefined && opened.has(card.key)}<span class="text">{card.text}</span>{/if}
  </span>
{/snippet}

<ul data-solid aria-label="Notifications">
  {#each cards as card (card.key)}
    <li>
      {#if card.text === undefined}
        <div class="card">{@render words(card)}</div>
      {:else}
        <button
          class="card"
          type="button"
          tabindex="-1"
          aria-expanded={opened.has(card.key)}
          onpointerdown={keepFocus}
          onclick={() => toggle(card.key)}
        >
          {@render words(card)}
        </button>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    margin: 0;
    padding: 0 16px;
    list-style: none;
  }

  .card {
    box-sizing: border-box;
    display: flex;
    gap: 12px;
    align-items: center;
    width: 100%;
    min-height: 48px;
    padding: 8px 14px;
    border: 0;
    border-radius: 14px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: var(--ui-text);
    text-align: left;
  }

  img {
    flex: none;
    width: 28px;
    height: 28px;
    object-fit: contain;
  }

  .words {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .from {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
  }

  /* All that the card says. */
  .from:only-child {
    color: inherit;
    font-size: inherit;
  }

  .title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-weight: bold;
  }

  .text {
    white-space: pre-line;
  }
</style>
