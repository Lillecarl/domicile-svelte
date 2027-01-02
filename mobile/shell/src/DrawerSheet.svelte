<!-- The open app drawer: a search field, the most used, then the rest A to
     Z. Text that names no app searches the web, or opens the address it is.
     It exists only while the drawer is up, so a closed drawer forgets its
     search and its scroll. -->
<script lang="ts">
  import { type Item, matching } from "@domicile-svelte/launcher";

  import AppTile from "./AppTile.svelte";
  import type { Pull } from "./pull";
  import { swipe } from "./swipe";

  const {
    pull,
    dragging,
    apps,
    frequent,
    unread,
    web,
    bottom,
    onrun,
    onclose,
    onswipe,
  }: {
    pull: number;
    dragging: boolean;
    /** Every app, A to Z. */
    apps: readonly Item[];
    /** The most launched, shown above the rest. */
    frequent: readonly Item[];
    /** How much in an app was not shown yet, by its item's key. */
    unread: Readonly<Record<string, number>>;
    /** The row that opens `query` in the browser, if it is one. */
    web: (query: string) => Item | undefined;
    /** Pixels at the bottom it stays above: the navigation bar and the keyboard. */
    bottom: number;
    onrun: (item: Item) => void;
    onclose: () => void;
    /** A finger pushing it back down, a step at a time. */
    onswipe: (pull: Pull) => void;
  } = $props();

  let query = $state("");
  let field = $state<HTMLInputElement>();
  const found = $derived(
    query.trim() === "" ? apps : matching(apps, query, ({ label, detail }) => [label, detail ?? ""]),
  );
  const webRow = $derived(web(query));

  /** Focus the search field, so the keyboard comes up. */
  export const search = () => field?.focus();

  const run = (item: Item) => {
    query = "";
    onrun(item);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const first = found[0] ?? webRow;
    if (first !== undefined) {
      run(first);
    }
  };

  // The list scrolls under a finger until it is back at its top; only then
  // does a finger moving down in it push the drawer.
  let listAtTop = $state(true);
  const mayPull = (event: PointerEvent) =>
    !(event.target instanceof Element && event.target.closest(".list") !== null) || listAtTop;
</script>

{#snippet tile(item: Item)}<AppTile {item} unread={unread[item.key]} onrun={run} />{/snippet}

<div
  class={["drawer", { dragging }]}
  role="dialog"
  aria-label="Apps"
  tabindex="-1"
  style:bottom="{bottom}px"
  style:translate="0 {(1 - pull) * 100}%"
  onkeydown={(event) => event.key === "Escape" && onclose()}
  {@attach swipe("down", onswipe, mayPull)}
>
  <button class="handle" type="button" aria-label="Close the apps" onclick={onclose}></button>
  <form onsubmit={submit}>
    <input
      bind:this={field}
      bind:value={query}
      type="search"
      placeholder="Search apps and the web"
      aria-label="Search apps and the web"
      autocomplete="off"
    />
  </form>
  <div class={["list", { top: listAtTop }]} onscroll={(event) => (listAtTop = event.currentTarget.scrollTop <= 0)}>
    {#if query.trim() === ""}
      {#if frequent.length > 0}
        <div class="grid frequent" role="group" aria-label="Most used">
          {#each frequent as item (item.key)}{@render tile(item)}{/each}
        </div>
      {/if}
      <!-- One grid, as a phone's drawer: a heading per letter left most
             rows with one or two apps. -->
      <div class="grid">
        {#each found as item (item.key)}{@render tile(item)}{/each}
      </div>
    {:else}
      <div class="grid">
        {#each found as item (item.key)}{@render tile(item)}{/each}
      </div>
      {#if webRow !== undefined}
        <button class="web" type="button" onclick={() => run(webRow)}>
          {#if webRow.icon !== undefined}<img class="small" src={webRow.icon} alt="" />{/if}
          <span>{webRow.label}</span>
        </button>
      {/if}
    {/if}
  </div>
</div>

<style>
  .drawer {
    position: absolute;
    inset: 0 0 auto;
    top: 12%;
    /* Under the navigation bar, which hides it as it slides in from below. */
    z-index: var(--layer-drawer);
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 6px 12px 0;
    box-sizing: border-box;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    border-radius: 20px 20px 0 0;
    transition: translate 200ms ease-out;
    touch-action: none;
  }

  .dragging {
    transition: none;
  }

  .handle {
    align-self: center;
    width: 48px;
    height: 5px;
    padding: 0;
    border: none;
    border-radius: 3px;
    background: var(--ui-border-normal);
  }

  input {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 16px;
    border: none;
    border-radius: 22px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    font-size: var(--ui-text);
    outline: none;
  }

  input:focus-visible {
    box-shadow: inset 0 0 0 2px var(--ui-accent-normal);
  }

  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-bottom: 12px;
    touch-action: pan-y;
  }

  /* At its top the engine pans only a finger moving up; one moving down is the drawer's. */
  .list.top {
    touch-action: pan-down;
  }

  .grid {
    display: grid;
    /* Four on an upright phone, more on its side, fewer with larger text. */
    grid-template-columns: repeat(auto-fill, minmax(max(88px, calc(78px * var(--ui-text-scale))), 1fr));
    gap: 14px 4px;
  }

  .frequent {
    padding-bottom: 14px;
    margin-bottom: 8px;
    border-bottom: 1px solid var(--ui-border-normal);
  }

  .web {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    margin-top: 16px;
    padding: 12px 16px;
    border: none;
    border-radius: 14px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    text-align: left;
  }

  .small {
    width: 24px;
    height: 24px;
  }
</style>
