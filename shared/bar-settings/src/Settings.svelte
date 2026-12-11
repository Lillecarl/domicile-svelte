<!--
  The domicile button on the bar. It opens a menu of the shell's own
  settings: the colour scheme the desk wears until the shell restarts, as
  `domicile send-shell theme <scheme>` sets it, and a reset to the config's.
-->
<script lang="ts">
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { type DeskTheme, SCHEMES } from "@domicile-svelte/theme";

  const {
    theme,
    onclose,
  }: {
    theme: DeskTheme;
    /** The menu closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const schemes = [...SCHEMES].sort((one, other) => one.name.localeCompare(other.name));

  let open = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    open = false;
    onclose?.();
  };

  // On each move of the selection, so the desk previews it.
  const wear = (slug: string) => {
    theme.chosen = slug === theme.configured ? undefined : slug;
  };
</script>

<span class="settings" bind:this={item}>
  <BarItem title="domicile settings" expanded={open} onclick={() => (open ? shut() : (open = true))}>
    <!-- domicile's mark: a house, in the bar's text colour. -->
    <svg class="logo" viewBox="0 0 16 16" role="img" aria-label="domicile settings">
      <path d="M8 1.5 1 7.5h2v7h4v-4h2v4h4v-7h2z" fill="currentColor" />
    </svg>
  </BarItem>
</span>

{#if open}
  <BarPanel {item} label="domicile settings" width="320px" onclose={shut}>
    <div class="menu">
      <label>
        <span>Theme</span>
        <select value={theme.worn} oninput={(event) => wear(event.currentTarget.value)}>
          {#each schemes as scheme (scheme.slug)}
            <option value={scheme.slug}>{scheme.name}</option>
          {/each}
        </select>
      </label>
      {#if theme.chosen !== undefined}
        <button type="button" onclick={() => (theme.chosen = undefined)}>Reset to {theme.configured}</button>
      {/if}
    </div>
  </BarPanel>
{/if}

<style>
  .settings {
    display: inline-flex;
  }

  .logo {
    width: 1em;
    height: 1em;
  }

  .menu {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
  }

  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  select,
  button {
    font: inherit;
    color: inherit;
    background: var(--ui-global-light-background);
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    padding: 4px 8px;
  }

  select {
    flex: 1;
    min-width: 0;
  }
</style>
