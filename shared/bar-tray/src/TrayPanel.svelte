<!--
  Every tray icon, pinned to the bar or not: the apps', then each installed
  extension with its switch in each browser profile, its site access, its
  options and Uninstall.
-->
<script lang="ts">
  import type { SiteAccess } from "@domicile-desktop/sdk/extension";
  import type { TrayItem } from "@domicile-desktop/sdk/tray";
  import { useDomicile, watch } from "@domicile-svelte/svelte";

  import { extensionKey, statusNotifierKey } from "./order";
  import { trayPins } from "./pins.svelte";

  const { items }: { items: readonly TrayItem[] } = $props();

  const { browser, extensions } = useDomicile();
  const installed = watch(extensions, "installed", () => extensions.installed ?? []);
  const profiles = watch(browser, "profilesChange", () => browser.profiles ?? []);

  const siteAccessOf = (value: string): SiteAccess =>
    value === "all_sites" || value === "specific_sites" ? value : "on_click";

  let error = $state<string>();
  const failed = (doing: string) => (reason: unknown) => {
    error = `${doing}: ${reason instanceof Error ? reason.message : String(reason)}`;
  };
</script>

{#snippet pin(key: string, name: string)}
  <label class="pin" title={trayPins.pinned(key) ? `Keep ${name} off the bar` : `Show ${name} on the bar`}>
    <input
      type="checkbox"
      checked={trayPins.pinned(key)}
      onchange={(event) => trayPins.setPinned(key, event.currentTarget.checked)}
    />
    On the bar
  </label>
{/snippet}

<div class="panel">
  <section aria-label="Apps">
    <h2>Apps</h2>
    {#if items.length > 0}
      <ul>
        {#each items as item (item.id)}
          <li class="row">
            {#if item.icon === undefined}<span class="icon" aria-hidden="true">
                {item.title.slice(0, 1)}
              </span>{:else}<img src={item.icon} alt="" />{/if}
            <span class="name">{item.title}</span>
            {@render pin(statusNotifierKey(item.id), item.title)}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="none">No app has an icon in the tray.</p>
    {/if}
  </section>

  <section aria-label="Extensions">
    <h2>Extensions</h2>
    {#if installed.current.length > 0}
      <ul>
        {#each installed.current as extension (extension.id)}
          <li class="extension">
            <div class="row">
              <img src={extension.icon} alt="" />
              <span class="name">{extension.name}</span>
              {@render pin(extensionKey(extension.id), extension.name)}
            </div>
            <div class="profiles">
              {#each profiles.current.filter( (profile) => profile.extensions.includes(extension.id) ) as profile (profile.id)}
                {const locked = $derived(profile.lockedExtensions.includes(extension.id))}
                <label title={locked ? "The config switches it here" : undefined}>
                  <input
                    type="checkbox"
                    checked={profile.enabledExtensions.includes(extension.id)}
                    disabled={locked}
                    onchange={(event) =>
                      browser
                        .setExtensionEnabled(profile.id, extension.id, event.currentTarget.checked)
                        .catch(failed(`Switching ${extension.name} in ${profile.name}`))}
                  />
                  <span class="dot" style:background={profile.color}></span>
                  {profile.name}
                </label>
              {/each}
            </div>
            <div class="buttons">
              {#if extension.siteAccess !== undefined}
                <select
                  aria-label="Sites {extension.name} can read and change"
                  value={extension.siteAccess}
                  disabled={extension.configured.includes("siteAccess")}
                  onchange={(event) =>
                    extensions
                      .configure(extension.id, { siteAccess: siteAccessOf(event.currentTarget.value) })
                      .catch(failed(`Changing ${extension.name}'s site access`))}
                >
                  <option value="on_click">When clicked</option>
                  {#if extension.siteAccess === "specific_sites"}
                    <option value="specific_sites">On {extension.sites.length} sites</option>
                  {/if}
                  <option value="all_sites">On all sites</option>
                </select>
              {/if}
              {#if extension.optionsUrl !== undefined}
                {const options = $derived(extension.optionsUrl)}
                <button onclick={() => browser.open(options)}>Options</button>
              {/if}
              {#if !extension.fromConfig}
                <button
                  class="danger"
                  onclick={() => extensions.uninstall(extension.id).catch(failed(`Uninstalling ${extension.name}`))}
                >
                  Uninstall
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="none">No extension is installed.</p>
    {/if}
  </section>

  {#if error !== undefined}<p class="error" role="alert">{error}</p>{/if}
</div>

<style>
  .panel,
  section,
  ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  h2 {
    margin: 0;
    font-size: var(--ui-text-small);
    color: var(--ui-global-dark-foreground);
    text-transform: uppercase;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  img,
  .icon {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    text-align: center;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pin,
  .profiles label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--ui-text-small);
    white-space: nowrap;
  }

  .extension {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
  }

  .profiles {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding-left: 26px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 4px;
  }

  .buttons {
    display: flex;
    gap: 6px;
    justify-content: flex-end;
  }

  button,
  select {
    padding: 2px 8px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--ui-text-small);
    cursor: pointer;
  }

  button:hover {
    background: var(--ui-global-light-background);
  }

  .danger {
    border-color: var(--ui-status-error);
    color: var(--ui-status-error);
  }

  .none {
    margin: 0;
    color: var(--ui-muted-foreground);
  }

  .error {
    margin: 0;
    color: var(--ui-status-error);
  }
</style>
