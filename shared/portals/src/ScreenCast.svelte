<!--
  What an application may record: a monitor, a window, or a browser window's
  page. Nothing is picked at first. Enter shares, Escape cancels.

  The shell's own recording asks here too. It starts with the only monitor
  picked, and offers the desktop's sound and the microphone, one switch each.
-->
<script lang="ts">
  import {
    CastSource,
    CastSourceKind,
    PortalAnswer,
    type ScreenCastBody,
    SHELL_APP_ID,
  } from "@domicile-desktop/sdk/portal";
  import { useDomicile } from "@domicile-svelte/svelte";
  import Modal from "@domicile-svelte/theme/modal";
  import Switch from "@domicile-svelte/theme/switch";
  import { untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";

  import { RECORDING, recordingOf, type Takes, takesOf } from "./recording";

  const {
    appId,
    to,
    body,
    answer,
  }: {
    appId: string;
    /** The TV it goes to, when the shell asked. */
    to?: string;
    body: ScreenCastBody;
    answer: (answer: PortalAnswer) => void;
  } = $props();

  const { browser } = useDomicile();
  // A new request gets a new component, so its body never changes here. The
  // browser windows are read once too: a pick is an index into the list.
  const asked = untrack(() => body);
  const record = untrack(() => appId === SHELL_APP_ID);
  const title = record ? "Record your screen" : "Share your screen";

  let takes = $state.raw(takesOf(localStorage.getItem(RECORDING)));
  const take = (next: Takes) => {
    takes = next;
    localStorage.setItem(RECORDING, JSON.stringify(next));
  };

  type Offer = { icon: string; label: string; detail: string; source: CastSource };
  const offer = (source: CastSource): Offer[] => {
    switch (source.kind) {
      case CastSourceKind.Monitor:
        return [
          {
            icon: "🖥",
            label: source.name,
            detail: `${source.description} ${source.size[0]}×${source.size[1]}`.trim(),
            source,
          },
        ];
      case CastSourceKind.Window:
        return [{ icon: "🗔", label: source.title || source.appId || "Untitled window", detail: source.appId, source }];
      case CastSourceKind.BrowserWindow:
        return [{ icon: "🌐", label: source.title || "Untitled page", detail: "browser page", source }];
      case CastSourceKind.Region:
        return [];
    }
  };
  const offers: readonly Offer[] = [
    ...asked.sources,
    ...(asked.browserWindows
      ? untrack(() => browser.windows ?? []).map(({ id, title }) => CastSource.BrowserWindow({ id, title }))
      : []),
  ]
    .flatMap(offer)
    .toSorted((a, b) => Number(a.icon !== "🖥") - Number(b.icon !== "🖥"));

  const monitors = offers.filter(({ source }) => source.kind === CastSourceKind.Monitor);
  const picked = new SvelteSet<number>(record && monitors.length === 1 ? [0] : []);
  let at = $state(0);

  const pick = (index: number) => {
    at = index;
    const was = picked.has(index);
    if (!asked.multiple) {
      picked.clear();
    }
    if (was) {
      picked.delete(index);
    } else {
      picked.add(index);
    }
  };

  const share = () => {
    if (picked.size > 0) {
      const sources = offers.filter((_, index) => picked.has(index)).map(({ source }) => source);
      answer(record ? recordingOf(sources, takes) : PortalAnswer.ScreenCast(sources));
    }
  };

  const keydown = (event: KeyboardEvent) => {
    // Space on a switch turns the switch.
    if (event.key === " " && event.target instanceof HTMLInputElement) {
      return;
    }
    switch (event.key) {
      case "Enter":
        share();
        break;
      case "ArrowDown":
        at = Math.min(offers.length - 1, at + 1);
        break;
      case "ArrowUp":
        at = Math.max(0, at - 1);
        break;
      case " ":
        pick(at);
        break;
      default:
        return;
    }
    event.preventDefault();
  };
</script>

<Modal
  label={title}
  width="680px"
  maxHeight="560px"
  danger
  oncancel={() => answer(PortalAnswer.Canceled())}
  onkeydown={keydown}
>
  <header>
    {#if record}
      <strong>{title}</strong>
    {:else if to === undefined}
      <strong>{title}</strong> <span>{appId || "An application"} asks to see it</span>
    {:else}
      <strong>Cast to {to}</strong>
    {/if}
  </header>
  <ul>
    {#each offers as { icon, label, detail, source }, index (source)}
      <li>
        <button
          type="button"
          tabindex="-1"
          class={["row", { chosen: index === at, picked: picked.has(index) }]}
          aria-pressed={picked.has(index)}
          onclick={() => pick(index)}
        >
          <span class="icon" aria-hidden="true">{picked.has(index) ? "✓" : icon}</span>
          <span class="name">{label}</span>
          <span class="detail">{detail}</span>
        </button>
      </li>
    {/each}
  </ul>
  {#if record}
    <div class="takes">
      <span aria-hidden="true">Sound</span>
      <Switch label="Sound" checked={takes.sound} onchange={() => take({ ...takes, sound: !takes.sound })} />
      <span aria-hidden="true">Microphone</span>
      <Switch
        label="Microphone"
        checked={takes.microphone}
        onchange={() => take({ ...takes, microphone: !takes.microphone })}
      />
    </div>
  {/if}
  <footer>
    <span class="note">Arrows move, Space picks</span>
    <button type="button" tabindex="-1" onclick={() => answer(PortalAnswer.Canceled())}>Cancel</button>
    <button type="button" tabindex="-1" class="accept" disabled={picked.size === 0} onclick={share}>
      {record ? "Record" : "Share"}
    </button>
  </footer>
</Modal>

<style>
  header,
  footer {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 12px;
  }

  .takes {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0 12px;
    align-items: center;
    padding: 4px 12px;
    border-block-end: 1px solid var(--ui-global-light-background);
  }

  .takes > span {
    line-height: var(--ui-row);
  }

  header span,
  .note,
  .detail {
    color: var(--ui-muted-foreground);
  }

  ul {
    flex: 1;
    margin: 0;
    padding: 4px;
    border-block: 1px solid var(--ui-global-light-background);
    list-style: none;
    overflow-y: auto;
  }

  button {
    padding: 4px 12px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  button:disabled {
    opacity: 0.5;
  }

  .row {
    display: flex;
    gap: 10px;
    width: 100%;
    padding: 8px 12px;
    background: transparent;
    text-align: left;
  }

  .row.chosen {
    background: var(--ui-global-light-background);
  }

  /* The Modal's card keeps the keyboard; the row it moves shows that. */
  :global([role="dialog"]:focus-visible) .row.chosen {
    outline: 2px solid var(--ui-global-normal-foreground);
    outline-offset: -2px;
  }

  .row.picked {
    color: var(--palette-green);
  }

  .icon {
    flex: none;
    width: 20px;
  }

  .name,
  .detail {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail {
    flex: 1;
    font-size: var(--ui-text-small);
    text-align: right;
  }

  .note {
    flex: 1;
  }

  .accept {
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }
</style>
