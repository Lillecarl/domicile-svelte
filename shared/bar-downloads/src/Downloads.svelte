<!--
  The desk's downloads, shown while there are any. The panel lists them newest
  first: cancel one in progress, open a finished one or its folder. It opens
  by itself as a download starts, as Chromium's download bubble does, without
  taking the keyboard, and stays until dismissed.
-->
<script lang="ts">
  import { type Download, DownloadState } from "@domicile-desktop/sdk/desktop/downloads";
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { failed, useDomicile, watch } from "@domicile-svelte/svelte";
  import { mdDownload } from "@domicile-svelte/theme/glyphs";

  import { detail, fileName, folder, fraction, started } from "./progress";

  const { downloads, processes, session } = useDomicile();
  const list = watch(downloads, "change", () => downloads.list ?? []);
  const locked = watch(session, "lockchange", () => session.locked !== false);

  const rows = $derived(list.current.toReversed());
  const running = $derived(rows.filter(({ state }) => state === DownloadState.InProgress));
  const done = $derived(fraction(running));
  const percent = $derived(done === undefined ? undefined : `${Math.floor(done * 100)}%`);
  const label = $derived(
    running.length === 0
      ? "Downloads"
      : [`Downloading ${running.length} file${running.length === 1 ? "" : "s"}`, percent]
          .filter((part) => part !== undefined)
          .join(", "),
  );

  let open = $state(false);
  // Opened by a download starting, not by the person: the keyboard stays in
  // the page they type in, and a press there leaves the panel up.
  let popped = $state(false);
  let unopened = $state<{ id: string; why: string }>();

  let known: ReadonlySet<string> | undefined;
  $effect(() => {
    const now = list.current;
    if (started(known, now) && !open && !locked.current) {
      open = true;
      popped = true;
    }
    known = new Set(now.map(({ id }) => id));
  });

  const shut = () => {
    if (open) {
      open = false;
      popped = false;
      unopened = undefined;
    }
  };
  /** Open the panel, or close it. */
  export const toggle = () => {
    if (open) {
      shut();
    } else if (rows.length > 0) {
      open = true;
      popped = false;
    }
  };

  $effect(() => {
    if (locked.current) {
      open = false;
    } else if (rows.length === 0) {
      shut();
    }
  });

  const launch = async (id: string, path: string) => {
    unopened = undefined;
    const ran = await processes.run(["domicile", "open", "--which", path]);
    ran.match({
      Ok: ({ code, stdout }) => {
        if (code === 0 && stdout.trim() !== "") {
          shut();
          processes.launch(["domicile", "open", path]);
        } else {
          unopened = { id, why: "No app opens this file." };
        }
      },
      Err: (error) => {
        failed("[downloads] what opens", path)(error);
        unopened = { id, why: "Could not open this file." };
      },
    });
  };
  const show = ({ id }: Download, path: string) => {
    launch(id, path).catch(failed("[downloads] open", path));
  };

  let item = $state<HTMLElement>();
</script>

{#if rows.length > 0}
  <span class="downloads" bind:this={item}>
    <BarItem title={label} expanded={open} onclick={toggle}>
      <span role="img" aria-label="Downloads">{mdDownload}</span>
      {#if percent !== undefined}<span>{percent}</span>{/if}
    </BarItem>
  </span>
{/if}

{#if open}
  <BarPanel {item} label="Downloads" width="460px" quiet={popped} onclose={shut}>
    <div class="body">
      <header>
        <h2 class="title">Downloads</h2>
        <button type="button" disabled={running.length === rows.length} onclick={() => downloads.clear()}>
          Clear
        </button>
      </header>
      <ul>
        {#each rows as download (download.id)}
          {const { id, path, receivedBytes, state, totalBytes } = $derived(download)}
          <li class="row">
            <span class="name">
              {fileName(path)}
              {#if state === DownloadState.InProgress && totalBytes > 0}
                <progress value={receivedBytes} max={totalBytes}></progress>
              {/if}
              <span class="detail">{detail(download)}</span>
              {#if unopened?.id === id}<span class="why">{unopened.why}</span>{/if}
            </span>
            {#if state === DownloadState.InProgress}
              <button type="button" onclick={() => downloads.cancel(id)}>Cancel</button>
            {:else}
              {#if state === DownloadState.Complete}
                <button type="button" onclick={() => show(download, path)}>Open</button>
                <button type="button" onclick={() => show(download, folder(path))}>Folder</button>
              {/if}
              <button
                type="button"
                title="Take off the list; the file stays"
                aria-label="Remove {fileName(path)}"
                onclick={() => downloads.remove(id)}
              >
                ✕
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    </div>
  </BarPanel>
{/if}

<style>
  .downloads {
    display: inline-flex;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  header {
    display: flex;
    align-items: center;
  }

  .title {
    flex: 1;
    margin: 0;
    font-size: inherit;
    font-weight: bold;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 8px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
  }

  .name {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .detail {
    color: var(--ui-muted-foreground);
    font-size: var(--ui-text-small);
  }

  .why {
    color: var(--ui-status-warning);
    font-size: var(--ui-text-small);
  }

  progress {
    appearance: none;
    width: 100%;
    height: 4px;
    border: 0;
  }

  progress::-webkit-progress-bar {
    border-radius: 2px;
    background: var(--ui-global-light-background);
  }

  progress::-webkit-progress-value {
    border-radius: 2px;
    background: var(--ui-accent-normal);
  }

  button {
    padding: 3px 10px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  button:not(:disabled):hover {
    background: var(--ui-border-normal);
  }

  button:disabled {
    opacity: 0.5;
  }
</style>
