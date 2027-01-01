<!-- The browser extensions, as a sheet over the bottom: a long press on Home
     opens it. A tap on one runs its action and opens its popup, as its
     toolbar button does on a desktop; the popup hangs under the status bar. -->
<script lang="ts">
  import Popup from "@domicile-svelte/bar-extensions/popup";
  import { useDomicile, watch } from "@domicile-svelte/svelte";

  const {
    top,
    bottom,
    onclose,
  }: {
    /** The status bar's height: the popup hangs below it. */
    top: number;
    /** The navigation bar's height: the sheet sits on it. */
    bottom: number;
    onclose: () => void;
  } = $props();

  const { extensions } = useDomicile();
  const list = watch(extensions, "change", () => (extensions.list ?? []).filter(({ enabled }) => enabled));

  let open = $state<{ url: string; profile: string }>();

  const run = (id: string, popup: string | undefined, profile: string) => {
    extensions.activate(id);
    if (popup === undefined) {
      onclose();
    } else {
      open = { url: popup, profile };
    }
  };
</script>

{#if open === undefined}
  <div class="scrim" role="presentation" onpointerdown={onclose}></div>
  <div class="sheet" role="dialog" aria-label="Extensions" style:bottom="{bottom}px">
    {#if list.current.length === 0}
      <p class="empty">No extensions</p>
    {:else}
      <ul>
        {#each list.current as extension (extension.id)}
          <li>
            <button type="button" onclick={() => run(extension.id, extension.popup, extension.profile)}>
              <span class="icon">
                <img src={extension.icon} alt="" />
                {#if extension.badgeText !== ""}
                  <span class="badge" style:background={extension.badgeColor}>{extension.badgeText}</span>
                {/if}
              </span>
              <span class="name">{extension.title || extension.name}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{:else}
  <div class="popup" style:--bar-height="{top}px">
    <Popup url={open.url} profile={open.profile} right={8} trigger={undefined} {onclose} />
  </div>
{/if}

<style>
  /* A popup sizes itself for a desktop toolbar, often wider than a phone:
     here it spans the screen, and its page lays out to that width. The
     !important beats the size the popup writes on its view. */
  .popup :global(.panel) {
    left: 8px;
  }
  .popup :global(webview) {
    width: calc(100vw - 16px) !important;
    max-height: calc(100vh - var(--bar-height) - 80px);
  }
  .scrim {
    position: absolute;
    inset: 0;
    z-index: var(--layer-sheet);
    background: color-mix(in srgb, var(--palette-black) 53%, transparent);
  }
  .sheet {
    position: absolute;
    left: 8px;
    right: 8px;
    z-index: var(--layer-sheet);
    padding: 16px;
    border-radius: 24px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(max(76px, calc(76px * var(--ui-text-scale))), 1fr));
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 8px 0;
    border: none;
    border-radius: 16px;
    background: none;
    color: inherit;
  }
  .icon {
    position: relative;
  }
  img {
    width: 40px;
    height: 40px;
  }
  .badge {
    position: absolute;
    right: -6px;
    bottom: -4px;
    padding: 0 4px;
    border-radius: 6px;
    font-size: var(--ui-text-small);
    line-height: 14px;
    color: var(--palette-white);
  }
  .name {
    max-width: 100%;
    overflow: hidden;
    font-size: var(--ui-text-small);
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .empty {
    margin: 0;
    text-align: center;
    color: var(--ui-global-dark-foreground);
  }
</style>
