<!--
  The WireGuard tunnels plugd reads from the kernel: each with a switch,
  how fresh its handshake is, and its details folded away. A wg-quick file
  in Downloads, or one chosen in the file chooser, imports as a new tunnel.
  Nothing when no plugd answers.
-->
<script lang="ts">
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { PickFile } from "@domicile-svelte/portals";
  import { acrossLocks, listen, now, Requests, useDomicile } from "@domicile-svelte/svelte";
  import { mdFileImport, mdShield } from "@domicile-svelte/theme/glyphs";
  import Switch from "@domicile-svelte/theme/switch";

  import Details from "./Details.svelte";
  import {
    downloadOffers,
    importOffer,
    newOffers,
    type Offer,
    offerOf,
    setTunnel,
    summaryOf,
    type Tunnel,
    tunnelRowsOf,
    watchTunnels,
  } from "./wireguard";

  const domicile = useDomicile();
  const requests = new Requests<SystemError>();
  const clock = now(1000);

  let reread = () => undefined as void;
  const reading = listen<Tunnel[] | undefined>(
    acrossLocks(domicile.session, (on) => {
      const watch = watchTunnels(domicile, on);
      reread = watch.reread;
      return watch.stop;
    }),
  );
  const tunnels = $derived(reading.current ?? []);

  const toggle = (tunnel: Tunnel) =>
    requests.run(tunnel.name, async () => {
      const result = await setTunnel(domicile, tunnel.name, !tunnel.up);
      reread();
      return result;
    });

  // Read when the panel opens and after each import; a tunnel that exists
  // drops its file from the list as soon as plugd lists it.
  let found = $state.raw<Offer[]>([]);
  const readDownloads = async () => {
    found = await downloadOffers(domicile.files);
  };
  $effect(() => {
    void readDownloads();
  });
  const offers = $derived(newOffers(found, tunnels));

  const importKey = (offer: Offer) => `import ${offer.name}`;
  const add = (offer: Offer, key = importKey(offer)) =>
    requests.run(key, async () => {
      const result = await importOffer(domicile, offer);
      reread();
      await readDownloads();
      return result;
    });

  const FROM_FILE = "import from a file";
  let picking = $state(false);
  // A chosen file whose name makes no tunnel name, as offerOf refuses it.
  let badName = $state(false);
  const picked = (path: string | undefined) => {
    picking = false;
    const offer = path === undefined ? undefined : offerOf(path);
    badName = path !== undefined && offer === undefined;
    if (offer !== undefined) add(offer, FROM_FILE);
  };
</script>

{#if reading.current !== undefined}
  <section>
    <h2>WireGuard</h2>
    <ul>
      {#each tunnels as tunnel (tunnel.name)}
        <li>
          <div class="row">
            <span class="icon" aria-hidden="true">{mdShield}</span>
            <span class="text">
              <span>{tunnel.name}</span>
              <span class="detail">{summaryOf(tunnel, clock.current.getTime() / 1000)}</span>
            </span>
            <Switch
              label="Tunnel {tunnel.name}"
              checked={tunnel.up}
              disabled={requests.pending(tunnel.name)}
              onchange={() => toggle(tunnel)}
            />
          </div>
          {#if requests.failed(tunnel.name) !== undefined}
            <p class="failure" title={requests.failed(tunnel.name)?.message}>
              {tunnel.up ? "Couldn't turn the tunnel off" : "Couldn't turn the tunnel on"}
            </p>
          {/if}
          <Details rows={tunnelRowsOf(tunnel)} />
        </li>
      {/each}
      {#each offers as offer (offer.path)}
        <li>
          <div class="row">
            <span class="icon" aria-hidden="true">{mdShield}</span>
            <span class="text">
              <span>{offer.name}</span>
              <span class="detail">{offer.path}</span>
            </span>
            <button
              type="button"
              class="action"
              aria-label="Import tunnel {offer.name}"
              disabled={requests.pending(importKey(offer))}
              onclick={() => add(offer)}
            >
              Import
            </button>
          </div>
          {#if requests.failed(importKey(offer)) !== undefined}
            <p class="failure" title={requests.failed(importKey(offer))?.message}>Couldn't import the tunnel</p>
          {/if}
        </li>
      {/each}
      <li>
        <div class="row">
          <span class="icon" aria-hidden="true">{mdFileImport}</span>
          <span class="text">Import from a file</span>
          <button
            type="button"
            class="action"
            aria-label="Choose a WireGuard file to import"
            disabled={requests.pending(FROM_FILE)}
            onclick={() => (picking = true)}
          >
            Choose
          </button>
        </div>
        {#if badName}
          <p class="failure">The file's name is the tunnel's: up to 15 letters, digits or _=+.- before .conf</p>
        {:else if requests.failed(FROM_FILE) !== undefined}
          <p class="failure" title={requests.failed(FROM_FILE)?.message}>Couldn't import the tunnel</p>
        {/if}
      </li>
    </ul>
  </section>
{/if}

{#if picking}
  <PickFile title="Import a WireGuard tunnel" filter={{ name: "WireGuard", extensions: ["conf"] }} onchosen={picked} />
{/if}

<style>
  section,
  ul,
  li {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  h2 {
    margin: 0 0 4px;
    color: var(--ui-accent-normal);
    font-size: var(--ui-text-small);
    font-weight: bold;
    text-transform: uppercase;
  }

  .row {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 8px;
    align-items: center;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
  }

  .icon {
    color: var(--ui-accent-normal);
  }

  .text {
    display: flex;
    flex-direction: column;
  }

  .detail {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
  }

  .action {
    padding: 3px 10px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font: inherit;
    cursor: pointer;
  }

  .action:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .failure {
    margin: 0;
    color: var(--ui-status-warning);
    font-size: var(--ui-text-small);
  }
</style>
