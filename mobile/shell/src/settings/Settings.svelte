<!-- The phone's Settings app: a window the shell draws itself, so it reaches
     what the shell reaches. Pages open on one another; Back closes the one on
     top. Search on the first page finds a setting on any page. -->
<script lang="ts">
  import {
    type FileChooserFilter,
    FileChooserMode,
    type PortalAnswer,
    PortalAnswerKind,
  } from "@domicile-desktop/sdk/portal";
  import { FileChooser } from "@domicile-svelte/portals";
  import { failed, useBack, useDomicile } from "@domicile-svelte/svelte";
  import { mdArrowLeft, mdCheck, mdMagnify } from "@domicile-svelte/theme/glyphs";
  import { type Snippet, untrack } from "svelte";

  import { type Entry, type Page, ROOT, search, sections, trail } from "./registry";
  import SettingRow from "./SettingRow.svelte";

  const {
    pages,
    entries,
    active,
    ontitle,
    panels = {},
  }: {
    pages: readonly Page[];
    entries: readonly Entry[];
    active: boolean;
    ontitle: (title: string) => void;
    /** A control the shell draws itself, under its own header at the top of a page, by page id. */
    panels?: Readonly<Partial<Record<string, { readonly title: string; readonly body: Snippet }>>>;
  } = $props();

  /** A page of entries, the list of one choice setting, or the editor of a text one. */
  type View = { readonly page: string } | { readonly choose: string } | { readonly edit: string };

  // A choice list this long gets a filter above it.
  const FILTER_FROM = 12;

  let views = $state.raw<readonly View[]>([{ page: ROOT }]);
  let query = $state("");
  let filter = $state("");
  let draft = $state("");
  /** The entry whose file the chooser picks, the files it takes, and the home it starts in. */
  let picking = $state<{ entry: Entry; filter: FileChooserFilter; home: string }>();
  const { files } = useDomicile();
  const pick = async (entry: Entry, filter: FileChooserFilter) => {
    const home = (await files.stat(".")).match({ Ok: ({ realPath }) => realPath ?? "/", Err: () => "/" });
    picking = { entry, filter, home };
  };
  const chosen = (entry: Entry, answer: PortalAnswer) => {
    picking = undefined;
    const path = answer.kind === PortalAnswerKind.FileChooser ? answer.chosen.paths[0] : undefined;
    if (path !== undefined) {
      entry.set?.(path);
    }
  };

  const view = $derived(views.at(-1) ?? { page: ROOT });
  const pageOf = (id: string) => pages.find((page) => page.id === id);
  const entryOf = (key: string) => entries.find((entry) => entry.key === key);
  const opened = $derived("page" in view ? undefined : entryOf("choose" in view ? view.choose : view.edit));
  const title = $derived("page" in view ? (pageOf(view.page)?.title ?? "Settings") : (opened?.title ?? "Settings"));
  $effect(() => {
    const now = title;
    untrack(() => ontitle(now));
  });

  const open = (next: View) => {
    views = [...views, next];
    filter = "";
  };
  const close = () => {
    views = views.slice(0, -1);
  };
  const goBack = () => {
    if (views.length > 1) {
      close();
    } else if (query !== "") {
      query = "";
    } else {
      return false;
    }
    return true;
  };
  const backButton = useBack();
  $effect(() => {
    if (backButton !== undefined && active) {
      return backButton.take(goBack);
    }
  });

  const onopen = (entry: Entry) => {
    if (entry.control.kind === "page") {
      open({ page: entry.control.page });
    } else if (entry.control.kind === "choice") {
      open({ choose: entry.key });
    } else if (entry.control.kind === "file") {
      pick(entry, entry.control.filter).catch(failed("[settings] home"));
    } else {
      const value = entry.value();
      draft = Array.isArray(value) ? value.join("\n") : String(value ?? "");
      open({ edit: entry.key });
    }
  };

  const onPage = $derived("page" in view ? entries.filter((entry) => entry.page === view.page) : []);
  const found = $derived("page" in view && view.page === ROOT ? search(entries, pages, query) : []);
  const iconOf = (entry: Entry) => (entry.control.kind === "page" ? pageOf(entry.control.page)?.icon : undefined);

  const choices = $derived.by(() => {
    if (opened?.control.kind !== "choice") {
      return [];
    }
    const words = filter.trim().toLowerCase();
    return words === ""
      ? opened.control.choices
      : opened.control.choices.filter((choice) => choice.label.toLowerCase().includes(words));
  });
  const choose = (entry: Entry, value: string) => {
    entry.set?.(value);
    close();
  };
  const save = (entry: Entry) => {
    entry.set?.(
      entry.control.kind === "lines"
        ? draft
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
        : draft,
    );
    close();
  };
  const reveal = (node: HTMLElement, chosen: boolean) => {
    if (chosen) {
      node.scrollIntoView({ block: "center" });
    }
  };
</script>

<div class="settings">
  <header>
    {#if views.length > 1}
      <button class="back" type="button" aria-label="Back" onclick={close}>{mdArrowLeft}</button>
      <h1 class="small">{title}</h1>
      {#if opened?.control.kind === "choice" && opened.control.choices.length >= FILTER_FROM}
        <label class="search filter">
          <span aria-hidden="true">{mdMagnify}</span>
          <input type="search" placeholder="Filter" aria-label="Filter {opened.title}" bind:value={filter} />
        </label>
      {/if}
    {:else}
      <h1>Settings</h1>
      <label class="search">
        <span aria-hidden="true">{mdMagnify}</span>
        <input type="search" placeholder="Search settings" aria-label="Search settings" bind:value={query} />
      </label>
    {/if}
  </header>

  <div class="body">
    {#if "page" in view}
      {#if query.trim() !== "" && view.page === ROOT}
        <div class="group">
          {#each found as entry (entry.key)}
            <SettingRow {entry} trail={trail(pages, entry.page).join(" › ")} {onopen} />
          {:else}
            <p class="empty">No setting matches “{query.trim()}”</p>
          {/each}
        </div>
      {:else}
        {const about = $derived(pageOf(view.page)?.about)}
        {#if view.page !== ROOT && about !== undefined}<p class="about">{about}</p>{/if}
        {const panel = $derived(panels[view.page])}
        {#if panel !== undefined}
          <h2 class="section">{panel.title}</h2>
          <div class="group panel">{@render panel.body()}</div>
        {/if}
        {#each sections(onPage) as section (section.title)}
          {#if section.title !== undefined}<h2 class="section">{section.title}</h2>{/if}
          <div class="group">
            {#each section.entries as entry (entry.key)}
              <SettingRow {entry} icon={iconOf(entry)} {onopen} />
            {/each}
          </div>
        {/each}
      {/if}
    {:else if opened !== undefined && "choose" in view}
      {const entry = $derived(opened)}
      <div class="group" role="radiogroup" aria-label={entry.title}>
        {#each choices as choice (choice.value)}
          {const chosen = $derived(choice.value === entry.value())}
          <button
            class="choice"
            type="button"
            role="radio"
            aria-checked={chosen}
            {@attach (node) => reveal(node, chosen)}
            onclick={() => choose(entry, choice.value)}
          >
            <span class="text">
              <span>{choice.label}</span>
              {#if choice.about !== undefined}<span class="sub">{choice.about}</span>{/if}
            </span>
            {#if chosen}<span class="check" aria-hidden="true">{mdCheck}</span>{/if}
          </button>
        {/each}
      </div>
    {:else if opened !== undefined}
      {const entry = $derived(opened)}
      {#if entry.about !== undefined}<p class="about">{entry.about}</p>{/if}
      {#if entry.control.kind === "lines"}
        <textarea class="editor" rows="8" aria-label={entry.title} bind:value={draft}></textarea>
      {:else}
        <input
          class="editor"
          type="text"
          aria-label={entry.title}
          placeholder={entry.control.kind === "text" ? entry.control.placeholder : undefined}
          bind:value={draft}
          onkeydown={(event) => event.key === "Enter" && save(entry)}
        />
      {/if}
      <div class="actions">
        {#if entry.overridden?.() && entry.reset !== undefined}
          <button
            type="button"
            onclick={() => {
              entry.reset?.();
              close();
            }}
          >
            Use the config's
          </button>
        {/if}
        <span class="gap"></span>
        <button type="button" onclick={close}>Cancel</button>
        <button class="primary" type="button" onclick={() => save(entry)}>Save</button>
      </div>
    {/if}
  </div>
</div>

{#if picking !== undefined}
  {const asked = $derived(picking)}
  <FileChooser
    body={{
      acceptLabel: "Choose",
      choices: [],
      currentFilter: 0,
      currentFolder: undefined,
      currentName: undefined,
      directory: false,
      files: [],
      filters: [asked.filter],
      home: asked.home,
      mode: FileChooserMode.Open,
      multiple: false,
      title: asked.entry.title,
    }}
    answer={(answer) => chosen(asked.entry, answer)}
  />
{/if}

<style>
  .settings {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
  }

  header {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 12px 16px 8px;
  }

  h1 {
    flex-basis: 100%;
    margin: 20px 4px 12px;
    font-size: 32px;
    font-weight: normal;
  }

  h1.small {
    flex: 1;
    flex-basis: auto;
    margin: 0;
    font-size: var(--ui-text-heading);
  }

  .back {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 22px;
    background: none;
    color: inherit;
    font-size: calc(var(--ui-icon) * 1.2);
  }

  .search {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding: 0 16px;
    border-radius: 24px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-icon);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: none;
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: var(--ui-text);
  }

  .filter {
    flex-basis: 100%;
    margin-top: 4px;
  }

  .body {
    flex: 1;
    overflow-y: auto;
    padding: 4px 0 24px;
    overscroll-behavior: contain;
  }

  .panel {
    padding: 8px 4px;
  }

  .section {
    margin: 20px 28px 8px;
    color: var(--ui-accent-normal);
    font-size: var(--ui-text-small);
    font-weight: bold;
    text-transform: uppercase;
  }

  .group {
    display: flex;
    flex-direction: column;
    margin: 0 12px;
    border-radius: 24px;
    background: var(--ui-global-normal-background);
    overflow: hidden;
  }

  .about,
  .empty {
    margin: 0 20px 12px;
    font-size: var(--ui-text-small);
    color: var(--ui-global-dark-foreground);
  }

  .empty {
    margin: 16px;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 4px 20px;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--ui-text);
    text-align: start;
  }

  .choice[aria-checked="true"] {
    color: var(--ui-accent-normal);
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
  }

  .sub {
    font-size: var(--ui-text-small);
    color: var(--ui-global-dark-foreground);
  }

  .check {
    font-size: var(--ui-icon);
  }

  .editor {
    box-sizing: border-box;
    width: calc(100% - 32px);
    margin: 0 16px;
    padding: 12px 14px;
    border: 2px solid var(--ui-accent-normal);
    border-radius: 16px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    font-size: var(--ui-text);
    resize: none;
  }

  .actions {
    display: flex;
    gap: 8px;
    margin: 16px;
  }

  .gap {
    flex: 1;
  }

  .actions button {
    min-height: 44px;
    padding: 0 18px;
    border: none;
    border-radius: 22px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  .actions .primary {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }
</style>
