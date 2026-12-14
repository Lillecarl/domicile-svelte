<!--
  One search over `sources`, over the desktop. Enter runs the selected row,
  and Shift+Enter lists its alternatives, such as the apps that open a file;
  Up and Down, Ctrl+N and Ctrl+P move; Escape goes back from that list, or
  closes, as focus leaving does.
-->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";

  import type { Item, Source } from "./item";
  import { back, chosenOf, found, listed, opened, pointed, rowsOf, stepped, typed } from "./launch";

  const {
    sources,
    placeholder = "Search",
    onclose,
  }: {
    sources: readonly Source[];
    placeholder?: string;
    /** Called before a row runs, so the row's own focus change wins. */
    onclose: () => void;
  } = $props();

  const id = $props.id();
  const { windows } = useDomicile();

  let launch = $state.raw(opened);
  const { nested, query } = $derived(launch);
  // bind:this sets null, not undefined, when the field goes.
  let input = $state<HTMLInputElement | null>();
  let list = $state<HTMLElement>();
  const items = $derived(rowsOf(launch, sources));
  const chosen = $derived(chosenOf(launch.selected, items.length));

  // A page has the keyboard until the shell takes it.
  $effect(() => {
    if (input !== undefined && input !== null) {
      windows.focusShell();
      input.focus();
    }
  });

  $effect(() => {
    list?.children[chosen]?.scrollIntoView({ block: "nearest" });
  });

  $effect(() => {
    const item = items[chosen];
    untrack(() => item?.preview?.());
  });

  // However it closes, a launcher that ran nothing undoes the previews.
  let ran = false;
  $effect(() => () => {
    if (!ran) {
      for (const source of sources) source.cancel?.();
    }
  });

  const run = (item: Item | undefined) => {
    if (item === undefined) {
      return;
    }
    ran = true;
    onclose();
    Promise.resolve(item.run()).catch((error: unknown) => console.error("[launcher]", item.key, error));
  };

  const listAlternatives = (item: Item | undefined) => {
    const alternatives = item?.alternatives;
    if (alternatives === undefined) {
      return;
    }
    const id = launch.nextId;
    launch = listed(launch, alternatives.title);
    alternatives
      .items()
      .then((items) => {
        launch = found(launch, id, items);
      })
      .catch((error: unknown) => {
        launch = found(launch, id, [], error instanceof Error ? error.message : String(error));
      });
  };

  const step = (by: number) => {
    launch = stepped(launch, by, items.length);
  };

  const keydown = (event: KeyboardEvent) => {
    const ctrl = event.ctrlKey && !event.altKey && !event.metaKey;
    switch (true) {
      case event.key === "Escape":
        if (nested === undefined) {
          onclose();
        } else {
          launch = back(launch);
        }
        break;
      case event.key === "Enter" && event.shiftKey:
        listAlternatives(items[chosen]);
        break;
      case event.key === "Enter":
        run(items[chosen]);
        break;
      case event.key === "ArrowDown" || (ctrl && event.key === "n"):
        step(1);
        break;
      case event.key === "ArrowUp" || (ctrl && event.key === "p"):
        step(-1);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const focusout = (event: FocusEvent) => {
    const to = event.relatedTarget;
    if (!(to instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(to))) {
      onclose();
    }
  };
</script>

<div class="launcher" role="dialog" aria-label={nested?.title ?? placeholder} onfocusout={focusout}>
  <label class="hidden" for="{id}-query">{nested?.title ?? placeholder}</label>
  <input
    bind:this={input}
    value={query}
    oninput={(event) => (launch = typed(launch, event.currentTarget.value))}
    onkeydown={keydown}
    id="{id}-query"
    placeholder={nested?.title ?? placeholder}
    spellcheck="false"
    role="combobox"
    aria-expanded={items.length > 0}
    aria-controls="{id}-list"
    aria-autocomplete="list"
    aria-activedescendant={items[chosen] === undefined ? undefined : `${id}-${chosen}`}
  />
  {#if nested !== undefined && (nested.items === undefined || nested.items.length === 0)}
    <p class="note" role="status">
      {nested.items === undefined ? "Looking…" : (nested.error ?? "Nothing to choose from")}
    </p>
  {/if}
  <ul bind:this={list} id="{id}-list" role="listbox" aria-label={nested?.title ?? placeholder}>
    {#each items as item, index (item.key)}
      <li role="none" data-domicile-private={item.private === true ? "" : undefined}>
        <button
          id="{id}-{index}"
          role="option"
          aria-selected={index === chosen}
          class:chosen={index === chosen}
          tabindex="-1"
          onpointermove={() => (launch = pointed(launch, index))}
          onclick={() => run(item)}
        >
          <span class="icon">
            {#if item.icon !== undefined}<img src={item.icon} alt="" />{/if}
          </span>
          <span class="label">{item.label}</span>
          {#if item.detail}<span class="detail">{item.detail}</span>{/if}
          {#if item.alternatives !== undefined && index === chosen}<span class="hint">Shift+Enter: open with</span>{/if}
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .launcher {
    position: fixed;
    top: 18cqh;
    left: 50%;
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: min(640px, calc(100cqw - 32px));
    max-height: 60cqh;
    translate: -50% 0;
    border: 2px solid var(--ui-accent-normal);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    box-shadow: var(--ui-shadow-xl);
    overflow: hidden;
    font: 14px var(--ui-font);
    color: var(--ui-global-normal-foreground);
  }

  input {
    padding: 10px 14px;
    border: 0;
    border-bottom: 1px solid var(--ui-global-light-background);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 16px;
    outline: none;
  }

  input:focus-visible {
    border-bottom-color: var(--ui-accent-normal);
  }

  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  ul {
    margin: 0;
    padding: 4px;
    list-style: none;
    overflow-y: auto;
  }

  button {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    padding: 6px 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .chosen {
    background: var(--ui-global-light-background);
  }

  .icon {
    flex: none;
    width: 24px;
    height: 24px;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .label {
    flex: none;
    max-width: 60%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .note {
    margin: 0;
    padding: 8px 14px;
    color: var(--palette-gray);
  }

  .hint {
    flex: none;
    color: var(--palette-gray);
    font-size: 11px;
  }

  .detail {
    flex: 1;
    overflow: hidden;
    color: var(--palette-gray);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
