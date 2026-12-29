<!--
  The drives panel: each removable drive with "Safely remove", and each of
  its volumes with mount or unmount, open, and unlock or lock with a
  passphrase. A refusal shows where it was asked, with UDisks2's words in
  its tooltip.
-->
<script lang="ts">
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { Requests, typeNow, useDomicile } from "@domicile-svelte/svelte";
  import { mdHarddisk, mdLock } from "@domicile-svelte/theme/glyphs";

  import { type Drive, sizeOf, type Volume, volumeName } from "./drives";
  import { lock, mount, remove, unlock, unmount } from "./udisks";

  const { drives, onopen }: { drives: readonly Drive[]; onopen: (where: string) => void } = $props();

  const domicile = useDomicile();
  const requests = new Requests<SystemError>();

  // The volume whose passphrase field is open, by block.
  let asking = $state<string>();
  let passphrase = $state("");

  const locked = (volume: Volume) => volume.encrypted && volume.cleartext === undefined;
  const mounted = (volume: Volume) => volume.mountPoints.length > 0;

  const mountAndOpen = (volume: Volume) =>
    requests.run(volume.block, async () =>
      (await mount(domicile, volume)).map((where) => {
        if (where !== "") {
          onopen(where);
        }
        return where;
      }),
    );

  const submit = (volume: Volume) => {
    const secret = passphrase;
    asking = undefined;
    passphrase = "";
    requests.run(volume.block, () => unlock(domicile, volume, secret));
  };

  const FAILED: Readonly<Record<string, string>> = {
    mount: "Couldn't mount it",
    unmount: "Couldn't unmount it",
    unlock: "Couldn't unlock it",
    lock: "Couldn't lock it",
  };
  // What the volume's last request was, for its refusal's words.
  const lastAsked = new Map<string, string>();
  const ask = (volume: Volume, what: "mount" | "unmount" | "unlock" | "lock") => {
    lastAsked.set(volume.block, what);
    switch (what) {
      case "mount":
        return mountAndOpen(volume);
      case "unmount":
        return requests.run(volume.block, () => unmount(domicile, volume));
      case "lock":
        return requests.run(volume.block, () => lock(domicile, volume));
      case "unlock":
        asking = asking === volume.block ? undefined : volume.block;
        passphrase = "";
        return undefined;
    }
  };
</script>

<div class="drives">
  <h2>Drives</h2>
  {#each drives as drive (drive.path)}
    <section>
      <header>
        <span class="text">
          <span class="name" title={drive.name}>{drive.name}</span>
          <span class="detail">{sizeOf(drive.size)}</span>
        </span>
        <button
          type="button"
          class="action quiet"
          title="Unmount and lock its volumes, then power it off"
          disabled={requests.pending(drive.path)}
          onclick={() => requests.run(drive.path, () => remove(domicile, drive))}
        >
          {requests.pending(drive.path) ? "…" : "Safely remove"}
        </button>
      </header>
      {#if requests.failed(drive.path) !== undefined}
        <p class="failure" title={requests.failed(drive.path)?.message}>Couldn't remove it safely</p>
      {/if}

      <ul>
        {#each drive.volumes as volume (volume.block)}
          {const pending = $derived(requests.pending(volume.block))}
          {const failed = $derived(requests.failed(volume.block))}
          <li>
            <div class="volume">
              <span class="icon" aria-hidden="true">{locked(volume) ? mdLock : mdHarddisk}</span>
              <span class="text">
                <span class="name" title={volumeName(volume)}>{volumeName(volume)}</span>
                <span class="detail" title={volume.mountPoints[0] ?? volume.device}>
                  {#if mounted(volume)}{volume.mountPoints[0]}{:else}{volume.device} · {locked(volume)
                      ? "locked"
                      : `${sizeOf(volume.size)} ${volume.type}`}{/if}
                </span>
              </span>
              <span class="buttons">
                {#if mounted(volume)}
                  <button type="button" class="action" onclick={() => onopen(volume.mountPoints[0] ?? "")}>Open</button>
                  <button type="button" class="action quiet" disabled={pending} onclick={() => ask(volume, "unmount")}>
                    {pending ? "…" : "Unmount"}
                  </button>
                {:else if locked(volume)}
                  <button type="button" class="action" disabled={pending} onclick={() => ask(volume, "unlock")}>
                    {pending ? "…" : "Unlock"}
                  </button>
                {:else}
                  <button type="button" class="action" disabled={pending} onclick={() => ask(volume, "mount")}>
                    {pending ? "…" : "Mount"}
                  </button>
                  {#if volume.encrypted}
                    <button type="button" class="action quiet" disabled={pending} onclick={() => ask(volume, "lock")}>
                      Lock
                    </button>
                  {/if}
                {/if}
              </span>
            </div>
            {#if asking === volume.block}
              <form
                class="passphrase"
                onsubmit={(event) => {
                  event.preventDefault();
                  submit(volume);
                }}
              >
                <!-- Focused as it opens: a press of Unlock asks for it. -->
                <input
                  type="password"
                  aria-label="Passphrase for {volume.device}"
                  bind:value={passphrase}
                  {@attach typeNow}
                />
                <button type="submit" class="action">Unlock</button>
              </form>
            {/if}
            {#if failed !== undefined}
              <p class="failure" title={failed.message}>{FAILED[lastAsked.get(volume.block) ?? "mount"]}</p>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  .drives {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  h2 {
    margin: 0;
    color: var(--ui-accent-normal);
    font-size: var(--ui-text-small);
    font-weight: bold;
    text-transform: uppercase;
  }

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

  header {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  .volume {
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
    min-width: 0;
  }

  .name,
  .detail {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .detail {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
  }

  .buttons {
    display: flex;
    gap: 4px;
  }

  button {
    border: 0;
    border-radius: 6px;
    font: inherit;
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .action {
    padding: 3px 10px;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .action.quiet {
    background: var(--ui-border-normal);
    color: var(--ui-global-normal-foreground);
  }

  .passphrase {
    display: flex;
    gap: 6px;
    margin: 0 8px;
  }

  .passphrase input {
    flex: 1;
    min-width: 0;
    padding: 3px 6px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
  }

  .failure {
    margin: 0;
    color: var(--ui-status-warning);
    font-size: var(--ui-text-small);
  }
</style>
