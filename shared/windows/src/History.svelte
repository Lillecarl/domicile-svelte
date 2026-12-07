<!-- The browsing history (Ctrl+H): searchable, last visited first. -->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";
  import { onMount } from "svelte";

  import { newest, shownUrl, type Visit } from "./visits";
  import type { BrowsingHistory } from "./visits.svelte";

  const {
    history,
    onopen,
    onclose,
  }: {
    history: BrowsingHistory;
    /** A row was chosen: show its page. */
    onopen: (url: string) => void;
    onclose: () => void;
  } = $props();

  const { windows } = useDomicile();
  let input = $state<HTMLInputElement>();
  let list = $state<HTMLElement>();
  let text = $state("");
  let highlighted = $state(0);
  const rows = $derived(newest(history.visits, text));

  const HOUR = 60 * 60 * 1000;
  const spans = [
    { label: "Last hour", ms: HOUR },
    { label: "Last day", ms: 24 * HOUR },
    { label: "Last week", ms: 7 * 24 * HOUR },
    { label: "All time", ms: Infinity },
  ];
  // Clearing asks once more: the first click arms the button.
  let armed = $state<string>();

  /** Take the keyboard. */
  export const focus = () => {
    windows.focusShell();
    input?.focus();
    input?.select();
  };

  onMount(focus);

  const when = (at: number) => {
    const date = new Date(at);
    return date.toDateString() === new Date().toDateString()
      ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  const show = (index: number) => {
    highlighted = index;
    list?.children[index]?.scrollIntoView({ block: "nearest" });
  };

  const remove = (visit: Visit) => {
    history.forget(visit.url);
    highlighted = Math.min(highlighted, Math.max(0, rows.length - 1));
  };

  const clear = (span: { label: string; ms: number }) => {
    if (armed !== span.label) {
      armed = span.label;
      return;
    }
    armed = undefined;
    history.clear(span.ms === Infinity ? 0 : Date.now() - span.ms);
    highlighted = 0;
  };

  const keydown = (event: KeyboardEvent) => {
    const row = rows[highlighted];
    if (event.key === "Escape") {
      event.preventDefault();
      onclose();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (rows.length > 0) {
        show((highlighted + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
      }
    } else if (event.key === "Enter" && row !== undefined) {
      event.preventDefault();
      onopen(row.url);
    } else if (event.key === "Delete" && event.shiftKey && row !== undefined) {
      event.preventDefault();
      remove(row);
    }
  };
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="history" role="dialog" aria-label="History" tabindex="-1" onkeydown={keydown}>
  <header>
    <input
      bind:this={input}
      bind:value={text}
      oninput={() => (highlighted = 0)}
      aria-label="Search the history"
      placeholder="Search the history"
      spellcheck="false"
    />
    <button type="button" aria-label="Close" onclick={onclose}>✕</button>
  </header>
  <ul bind:this={list} role="listbox" aria-label="Visited pages">
    {#each rows as visit, index (visit.url)}
      <li class:highlighted={index === highlighted} role="option" aria-selected={index === highlighted}>
        <button type="button" class="open" title={visit.url} onclick={() => onopen(visit.url)}>
          <span class="title">{visit.title === "" ? shownUrl(visit.url) : visit.title}</span>
          <span class="url">{shownUrl(visit.url)}</span>
          <span class="when">{when(visit.last)}</span>
        </button>
        <button type="button" class="remove" aria-label="Remove from the history" onclick={() => remove(visit)}>
          ✕
        </button>
      </li>
    {:else}
      <li class="empty">{text === "" ? "No history" : "Nothing matches"}</li>
    {/each}
  </ul>
  <footer>
    <span>Clear:</span>
    {#each spans as span (span.label)}
      <button type="button" class:armed={armed === span.label} onclick={() => clear(span)}>
        {armed === span.label ? `${span.label}: sure?` : span.label}
      </button>
    {/each}
  </footer>
</div>

<style>
  .history {
    position: absolute;
    inset: 8px 16px auto;
    z-index: 1;
    display: flex;
    flex-direction: column;
    max-height: calc(100% - 16px);
    border: 1px solid var(--ui-border-normal);
    border-radius: 8px;
    background: var(--ui-global-normal-background);
    box-shadow: 0 8px 24px #000a;
    color: var(--ui-global-normal-foreground);
    font:
      13px "Hack Nerd Font",
      monospace;
  }

  header,
  footer {
    display: flex;
    gap: 4px;
    align-items: center;
    padding: 4px;
  }

  footer {
    flex-wrap: wrap;
    border-top: 1px solid var(--ui-border-normal);
    color: var(--ui-global-dark-foreground);
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 4px 8px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  ul {
    min-height: 0;
    margin: 0;
    padding: 0 4px;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    border-radius: 6px;
  }

  li.highlighted {
    background: var(--ui-global-light-background);
  }

  .empty {
    padding: 8px;
    color: var(--ui-global-dark-foreground);
  }

  button {
    padding: 4px 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
  }

  button:hover {
    background: var(--ui-border-normal);
  }

  .open {
    display: flex;
    flex: 1;
    gap: 8px;
    min-width: 0;
    text-align: left;
  }

  .title,
  .url {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    flex: 0 1 auto;
  }

  .url {
    flex: 1 1 0;
    color: var(--ui-global-dark-foreground);
  }

  .when {
    flex: none;
    color: var(--ui-global-dark-foreground);
  }

  .remove {
    color: var(--ui-global-dark-foreground);
  }

  .armed {
    color: var(--palette-red);
  }
</style>
