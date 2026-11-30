<!--
  A file browser in a window of the strip. Keys:
  Enter opens, Backspace or Alt+Up goes up, Alt+Left and Alt+Right go back
  and forward, Ctrl+L types a path, a letter filters; F2 renames, Delete moves
  to the trash, Ctrl+C, Ctrl+X and Ctrl+V copy and move, Ctrl+Shift+N makes a
  folder, Ctrl+H shows hidden files, Ctrl+Space marks one of several.
-->
<script lang="ts">
  import { type FilePreview, FilePreviewKind, previewFile } from "@domicile-desktop/sdk/file-preview";
  import { FileType } from "@domicile-desktop/sdk/system";
  import { useDomicile } from "@domicile-svelte/svelte";
  import { tick, untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";

  import { clip } from "./clip.svelte";
  import { homeUrl, type MediaKind, mediaOf, readable } from "./media";
  import {
    type Entry,
    freeName,
    isName,
    joined,
    listed,
    nameOf,
    parentOf,
    pasteArgvs,
    renameArgv,
    shown,
    sizeText,
    trashArgv,
    typed,
  } from "./paths";

  const {
    start = "",
    gio = "gio",
    active,
    ontitle,
    onclose,
    onfocus,
  }: {
    /** The folder it opens in; the home when empty. */
    start?: string;
    /** The gio program that trashes, renames, copies and moves: a path, or a name on PATH. */
    gio?: string;
    /** Whether it has the keyboard. */
    active: boolean;
    ontitle: (title: string) => void;
    onclose: () => void;
    onfocus: () => void;
  } = $props();

  const domicile = useDomicile();
  const { files, processes } = domicile;

  let root = $state<HTMLElement>();
  let list = $state<HTMLElement>();
  let filterField = $state<HTMLInputElement>();
  let pathField = $state<HTMLInputElement>();
  let renameField = $state<HTMLInputElement>();

  let home = $state("");
  let folder = $state("");
  let back = $state.raw<readonly string[]>([]);
  let forward = $state.raw<readonly string[]>([]);
  let entries = $state.raw<readonly Entry[]>([]);
  let problem = $state<string>();
  let filter = $state("");
  let hidden = $state(false);
  let at = $state(0);
  const marked = new SvelteSet<string>();
  let editingPath = $state(false);
  let pathText = $state("");
  let renaming = $state<string>();
  let renameText = $state("");
  let preview = $state.raw<FilePreview>();
  // Bumped to read the folder again after a change made here.
  let reread = $state(0);
  // A folder just made, to rename once the listing has it.
  let toRename = $state<string>();
  $effect(() => {
    const index = toRename === undefined ? -1 : rows.findIndex(({ name }) => name === toRename);
    if (toRename !== undefined && index >= 0) {
      at = index;
      startRename(toRename);
      toRename = undefined;
    }
  });

  const rows = $derived(listed(entries, hidden, filter));
  const current = $derived(rows[at]);
  /** What an action acts on: the marked ones, else the one under the cursor. */
  const chosen = $derived(
    marked.size > 0
      ? [...marked].map((name) => joined(folder, name))
      : current === undefined
        ? []
        : [joined(folder, current.name)],
  );

  // Relative paths start at the home, so the home is what "." resolves to.
  $effect(() => {
    files
      .stat(".")
      .then((stat) =>
        stat.match({
          Ok: ({ realPath }) => {
            home = realPath ?? "/";
            folder = start === "" ? home : typed(start, home, home);
          },
          Err: (error) => (problem = error.message),
        }),
      )
      .catch((error: unknown) => (problem = String(error)));
  });

  // Untracked: the strip hands new hooks on each change, the title's too.
  $effect(() => {
    const title = folder === "" ? undefined : nameOf(shown(folder, home));
    if (title !== undefined) {
      untrack(() => ontitle(title));
    }
  });

  // The last folder asked for: a slow listing must not replace a newer one.
  $effect(() => {
    const path = folder;
    void reread;
    if (path === "") {
      return;
    }
    let live = true;
    const read = async () => {
      const found = await files.readDir(path);
      const got = await found.match<Promise<Entry[] | string>>({
        Err: async (error) => `Cannot read ${shown(path, home)}: ${error.message}`,
        Ok: (all) =>
          Promise.all(
            all.map(async ({ name, fileType }): Promise<Entry> => {
              const stat = await files.stat(joined(path, name));
              return stat.match({
                Ok: (info) => ({
                  name,
                  folder: info.fileType === FileType.Directory,
                  size: info.fileType === FileType.Directory ? undefined : info.size,
                  modifiedMs: info.modifiedMs,
                }),
                // A link to nothing still shows, as a file.
                Err: () => ({ name, folder: fileType === FileType.Directory, size: undefined, modifiedMs: undefined }),
              });
            }),
          ),
      });
      if (live) {
        entries = typeof got === "string" ? [] : got;
        problem = typeof got === "string" ? got : undefined;
      }
    };
    read().catch((error: unknown) => live && (problem = String(error)));
    return () => {
      live = false;
    };
  });

  // Changes made elsewhere show as they happen.
  $effect(() => {
    const path = folder;
    if (path === "") {
      return;
    }
    let stop: (() => void) | undefined;
    let live = true;
    files
      .watch(path)
      .then((watched) =>
        watched.match({
          Ok: async (watch) => {
            stop = watch.stop;
            if (!live) {
              watch.stop();
              return;
            }
            const reader = watch.items.getReader();
            while (live && !(await reader.read()).done) {
              reread += 1;
            }
          },
          Err: () => undefined,
        }),
      )
      .catch(() => undefined);
    return () => {
      live = false;
      stop?.();
    };
  });

  $effect(() => {
    const path = current === undefined || folder === "" ? undefined : joined(folder, current.name);
    if (path === undefined) {
      preview = undefined;
      return;
    }
    let live = true;
    previewFile(domicile, path)
      .then((got) => live && (preview = got))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  });

  // What the browser draws itself. The shell's page cannot load file://
  // addresses; the engine streams the home as domicile://home/ instead, by
  // ranges, so a video loads only what it shows. Elsewhere, only a small
  // image or PDF is read into the page. A moment after the cursor stops, so
  // walking a folder of photos loads only the one it stops on.
  const MEDIA_AFTER_MS = 150;
  let media = $state.raw<{ kind: MediaKind; url: string } | { kind: "unserved" }>();
  $effect(() => {
    const entry = current;
    const kind = entry === undefined || entry.folder ? undefined : mediaOf(entry.name);
    media = undefined;
    if (entry === undefined || kind === undefined || folder === "") {
      return;
    }
    const path = joined(folder, entry.name);
    const served = homeUrl(path, home);
    if (served === undefined && !readable(kind.kind, entry.size)) {
      media = { kind: "unserved" };
      return;
    }
    let url: string | undefined;
    let live = true;
    const timer = setTimeout(() => {
      if (served !== undefined) {
        media = { kind: kind.kind, url: served };
        return;
      }
      files
        .read(path)
        .then((read) =>
          read.match({
            Ok: (bytes) => {
              if (live) {
                url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: kind.mime }));
                media = { kind: kind.kind, url };
              }
            },
            Err: () => undefined,
          }),
        )
        .catch(() => undefined);
    }, MEDIA_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      if (url !== undefined) {
        URL.revokeObjectURL(url);
      }
    };
  });

  $effect(() => {
    if (active && !editingPath && renaming === undefined) {
      void tick().then(() => list?.focus({ preventScroll: true }));
    }
  });

  $effect(() => {
    list?.children[at]?.scrollIntoView({ block: "nearest" });
  });

  const go = (path: string, record = true) => {
    if (path === folder) {
      return;
    }
    if (record && folder !== "") {
      back = [...back, folder];
      forward = [];
    }
    folder = path;
    filter = "";
    at = 0;
    marked.clear();
  };

  const goBack = () => {
    const to = back.at(-1);
    if (to !== undefined) {
      forward = [folder, ...forward];
      back = back.slice(0, -1);
      go(to, false);
    }
  };

  const goForward = () => {
    const [to, ...rest] = forward;
    if (to !== undefined) {
      back = [...back, folder];
      forward = rest;
      go(to, false);
    }
  };

  const goUp = () => {
    const was = nameOf(folder);
    go(parentOf(folder));
    // The cursor lands on the folder just left, once the listing comes.
    const land = () => {
      const index = rows.findIndex(({ name }) => name === was);
      if (index >= 0) {
        at = index;
      }
    };
    setTimeout(land, 100);
  };

  const open = (entry: Entry | undefined) => {
    if (entry === undefined) {
      return;
    }
    const path = joined(folder, entry.name);
    if (entry.folder) {
      go(path);
    } else {
      processes.launch(["xdg-open", path], "files");
    }
  };

  /** Run a gio command; its complaint, if any, shows at the bottom. */
  const run = async (argv: readonly string[]): Promise<boolean> => {
    const ran = await processes.run([gio, ...argv.slice(1)]);
    const failed = ran.match({
      Ok: ({ code, stderr }) => (code === 0 ? undefined : stderr.trim() || `gio ${argv[1]} failed`),
      Err: (error) => `${gio}: ${error.message}`,
    });
    problem = failed;
    reread += 1;
    return failed === undefined;
  };

  const trash = async () => {
    if (chosen.length > 0 && (await run(trashArgv(chosen)))) {
      marked.clear();
    }
  };

  const paste = async () => {
    const taken = clip.taken;
    if (taken === undefined) {
      return;
    }
    const names = new Set(entries.map(({ name }) => name));
    for (const argv of pasteArgvs(taken.how, taken.paths, folder, names)) {
      if (!(await run(argv))) {
        break;
      }
    }
    // What was cut is gone from where it was: a second paste has nothing.
    if (taken.how === "move") {
      clip.taken = undefined;
    }
  };

  const newFolder = async () => {
    const name = freeName("New folder", new Set(entries.map((entry) => entry.name)));
    const made = await files.createDir(joined(folder, name));
    made.match({
      Ok: () => {
        reread += 1;
        toRename = name;
      },
      Err: (error) => (problem = error.message),
    });
  };

  const startRename = (name: string) => {
    renaming = name;
    renameText = name;
    void tick().then(() => {
      const dot = name.lastIndexOf(".");
      renameField?.focus();
      renameField?.setSelectionRange(0, dot > 0 ? dot : name.length);
    });
  };

  const finishRename = async () => {
    const from = renaming;
    renaming = undefined;
    const to = renameText.trim();
    if (from !== undefined && to !== from && isName(to)) {
      await run(renameArgv(joined(folder, from), to));
      const index = () => rows.findIndex(({ name }) => name === to);
      setTimeout(() => index() >= 0 && (at = index()), 100);
    }
    list?.focus();
  };

  const editPath = () => {
    editingPath = true;
    pathText = shown(folder, home);
    void tick().then(() => pathField?.select());
  };

  const move = (to: number) => {
    at = Math.max(0, Math.min(rows.length - 1, to));
  };

  const listKey = (event: KeyboardEvent) => {
    const chord = [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.key]
      .filter(Boolean)
      .join("+");
    const actions: Record<string, () => void> = {
      ArrowDown: () => move(at + 1),
      ArrowUp: () => move(at - 1),
      PageDown: () => move(at + 10),
      PageUp: () => move(at - 10),
      Home: () => move(0),
      End: () => move(rows.length - 1),
      Enter: () => open(current),
      Backspace: () => (filter === "" ? goUp() : (filter = filter.slice(0, -1))),
      "Alt+ArrowUp": goUp,
      "Alt+ArrowLeft": goBack,
      "Alt+ArrowRight": goForward,
      "Ctrl+l": editPath,
      "Ctrl+f": () => filterField?.focus(),
      "Ctrl+h": () => (hidden = !hidden),
      "Ctrl+a": () => rows.forEach(({ name }) => marked.add(name)),
      "Ctrl+ ": () => {
        if (current !== undefined) {
          if (marked.has(current.name)) {
            marked.delete(current.name);
          } else {
            marked.add(current.name);
          }
          move(at + 1);
        }
      },
      Escape: () => {
        if (filter !== "" || marked.size > 0) {
          filter = "";
          marked.clear();
        }
      },
      F2: () => current !== undefined && startRename(current.name),
      Delete: () => void trash(),
      "Ctrl+c": () => (clip.taken = { how: "copy", paths: chosen }),
      "Ctrl+x": () => (clip.taken = { how: "move", paths: chosen }),
      "Ctrl+v": () => void paste(),
      "Ctrl+Shift+N": () => void newFolder(),
      "Ctrl+w": onclose,
    };
    const action = actions[chord];
    if (action !== undefined) {
      event.preventDefault();
      action();
    } else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      // A letter filters the folder, as typing in a list does.
      event.preventDefault();
      filter += event.key;
      at = 0;
    }
  };

  const when = (ms: number | undefined) =>
    ms === undefined
      ? ""
      : new Date(ms).toLocaleString([], {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });

  const crumbs = $derived.by(() => {
    if (folder === "") {
      return [];
    }
    const inHome = folder === home || folder.startsWith(`${home}/`);
    const base = inHome ? home : "/";
    const rest = folder.slice(base.length).split("/").filter(Boolean);
    return [
      { label: inHome ? "~" : "/", path: base },
      ...rest.map((name, index) => ({ label: name, path: joined(base, rest.slice(0, index + 1).join("/")) })),
    ];
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="files" bind:this={root} onfocusin={onfocus} onpointerdown={onfocus}>
  <header>
    <button type="button" title="Back (Alt+Left)" disabled={back.length === 0} onclick={goBack}>{"\u{f004d}"}</button>
    <button type="button" title="Forward (Alt+Right)" disabled={forward.length === 0} onclick={goForward}>
      {"\u{f0054}"}
    </button>
    <button type="button" title="Up (Backspace)" disabled={folder === "/"} onclick={goUp}>{"\u{f005d}"}</button>
    {#if editingPath}
      <input
        class="path"
        bind:this={pathField}
        bind:value={pathText}
        aria-label="Go to a folder"
        spellcheck="false"
        onkeydown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            editingPath = false;
            go(typed(pathText, home, folder).replace(/(.)\/+$/, "$1"));
          } else if (event.key === "Escape") {
            event.preventDefault();
            editingPath = false;
          }
        }}
        onblur={() => (editingPath = false)}
      />
    {:else}
      <nav class="crumbs" aria-label="Folder" ondblclick={editPath}>
        {#each crumbs as crumb, index (crumb.path)}
          {#if index > 1}<span class="sep">/</span>{/if}
          <button type="button" class:here={crumb.path === folder} onclick={() => go(crumb.path)}>{crumb.label}</button>
        {/each}
      </nav>
    {/if}
    <input
      class="filter"
      bind:this={filterField}
      bind:value={filter}
      oninput={() => (at = 0)}
      onkeydown={(event) => {
        if (event.key === "Escape" || event.key === "Enter" || event.key === "ArrowDown") {
          event.preventDefault();
          list?.focus();
          if (event.key === "Enter") {
            open(current);
          }
        }
      }}
      placeholder="Filter"
      aria-label="Filter this folder"
      spellcheck="false"
    />
    <button type="button" title="New folder (Ctrl+Shift+N)" onclick={() => void newFolder()}>{"\u{f0257}"}</button>
    <button type="button" title="Hidden files (Ctrl+H)" aria-pressed={hidden} onclick={() => (hidden = !hidden)}>
      {hidden ? "\u{f0208}" : "\u{f0209}"}
    </button>
  </header>
  <div class="body">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <ul
      bind:this={list}
      role="listbox"
      tabindex="0"
      aria-label="Files in {shown(folder, home)}"
      aria-multiselectable="true"
      onkeydown={listKey}
    >
      {#each rows as entry, index (entry.name)}
        <li
          role="option"
          aria-selected={index === at}
          class:at={index === at}
          class:marked={marked.has(entry.name)}
          onclick={(event) => {
            at = index;
            if (event.ctrlKey) {
              if (marked.has(entry.name)) {
                marked.delete(entry.name);
              } else {
                marked.add(entry.name);
              }
            }
          }}
          ondblclick={() => open(entry)}
          onkeydown={() => undefined}
        >
          <span class="icon" aria-hidden="true">{entry.folder ? "\u{f024b}" : "\u{f0214}"}</span>
          {#if renaming === entry.name}
            <input
              class="rename"
              bind:this={renameField}
              bind:value={renameText}
              aria-label="New name"
              spellcheck="false"
              onkeydown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                  event.preventDefault();
                  void finishRename();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  renaming = undefined;
                  list?.focus();
                }
              }}
              onblur={() => void finishRename()}
            />
          {:else}
            <span class="name">{entry.name}</span>
          {/if}
          <span class="size">{entry.size === undefined ? "" : sizeText(entry.size)}</span>
          <span class="when">{when(entry.modifiedMs)}</span>
        </li>
      {:else}
        <li class="empty">{filter === "" ? "Empty folder" : "Nothing matches"}</li>
      {/each}
    </ul>
    {#if current !== undefined && media !== undefined}
      <aside class="preview media" aria-label="Preview of {current.name}">
        {#if media.kind === "image"}
          <img src={media.url} alt={current.name} />
        {:else if media.kind === "video"}
          <!-- svelte-ignore a11y_media_has_caption -->
          <!-- Only enough to show a still a tenth in, as the first frame is often black; more when played. -->
          <video
            src={media.url}
            controls
            muted
            preload="metadata"
            onloadedmetadata={(event) => {
              const video = event.currentTarget;
              video.currentTime = Number.isFinite(video.duration) ? video.duration / 10 : 0;
            }}
          ></video>
        {:else if media.kind === "audio"}
          {#if preview?.kind === FilePreviewKind.Audio}
            {#if preview.tags.cover !== undefined}<img src={preview.tags.cover} alt="" />{/if}
            <p>{preview.tags.title ?? current.name}</p>
            <p class="dim">{[preview.tags.artist, preview.tags.album].filter(Boolean).join(" · ")}</p>
          {/if}
          <audio src={media.url} controls preload="metadata"></audio>
        {:else if media.kind === "pdf"}
          <iframe src={media.url} title={current.name}></iframe>
        {:else if media.kind === "unserved"}
          <p class="dim">Previewed only in your home, outside hidden folders</p>
        {/if}
      </aside>
    {:else if preview !== undefined && current !== undefined}
      <aside class="preview" aria-label="Preview of {current.name}">
        {#if preview.kind === FilePreviewKind.Text}
          <pre>{preview.text}</pre>
        {:else if preview.kind === FilePreviewKind.Directory}
          <ul>
            {#each preview.entries as name (name)}<li>{name}</li>{/each}
          </ul>
        {:else if preview.kind === FilePreviewKind.Audio}
          {#if preview.tags.cover !== undefined}<img src={preview.tags.cover} alt="" />{/if}
          <p>{preview.tags.title ?? current.name}</p>
          <p class="dim">{[preview.tags.artist, preview.tags.album].filter(Boolean).join(" · ")}</p>
        {:else}
          <p class="dim">No preview</p>
        {/if}
      </aside>
    {/if}
  </div>
  <footer>
    {#if problem !== undefined}
      <span class="problem">{problem}</span>
    {:else}
      <span>
        {rows.length} items{marked.size > 0 ? ` · ${marked.size} marked` : ""}{clip.taken === undefined
          ? ""
          : ` · ${clip.taken.paths.length} to ${clip.taken.how === "copy" ? "copy" : "move"} (Ctrl+V)`}
      </span>
    {/if}
  </footer>
</div>

<style>
  .files {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: 8px;
    background: #1e1e2e;
    color: #cdd6f4;
    font:
      13px "Hack Nerd Font",
      monospace;
  }

  header,
  footer {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: center;
    padding: 4px;
  }

  header {
    border-bottom: 1px solid #313244;
  }

  footer {
    border-top: 1px solid #313244;
    color: #a6adc8;
  }

  button {
    padding: 4px 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
  }

  button:not(:disabled):hover {
    background: #313244;
  }

  button:disabled {
    opacity: 0.4;
  }

  button[aria-pressed="true"] {
    color: #cba6f7;
  }

  input {
    min-width: 0;
    padding: 4px 8px;
    border: 0;
    border-radius: 6px;
    background: #313244;
    color: inherit;
    font: inherit;
  }

  .path {
    flex: 1;
  }

  .filter {
    width: 12ch;
  }

  .crumbs {
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }

  .crumbs button {
    padding: 4px;
  }

  .crumbs .here {
    color: #89b4fa;
  }

  .sep {
    color: #6c7086;
  }

  .body {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  ul {
    margin: 0;
    padding: 4px;
    list-style: none;
  }

  .body > ul {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    outline: none;
  }

  li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 2px 6px;
    border-radius: 6px;
    cursor: default;
  }

  li.marked {
    background: #45475a;
  }

  li.at {
    background: #313244;
    box-shadow: inset 2px 0 0 #89b4fa;
  }

  .body > ul:focus li.at {
    background: #45475a;
  }

  .icon {
    flex: none;
    color: #89b4fa;
  }

  .name,
  .rename {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .size,
  .when {
    flex: none;
    color: #a6adc8;
    text-align: right;
  }

  .size {
    width: 8ch;
  }

  .when {
    width: 18ch;
  }

  .empty {
    color: #a6adc8;
  }

  /* Fixed, so a PDF viewer's own width does not widen it. */
  .preview {
    flex: 0 0 40%;
    min-width: 0;
    padding: 8px;
    overflow: auto;
    border-left: 1px solid #313244;
  }

  .preview pre {
    margin: 0;
    font:
      12px "Hack Nerd Font",
      monospace;
    white-space: pre-wrap;
    word-break: break-all;
  }

  .preview img {
    max-width: 100%;
    border-radius: 6px;
  }

  .preview.media {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;
  }

  .preview.media img,
  .preview.media video {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  .preview.media audio {
    width: 100%;
  }

  .preview.media iframe {
    flex: 1;
    align-self: stretch;
    border: 0;
    border-radius: 6px;
  }

  .dim {
    color: #a6adc8;
  }

  .problem {
    color: #f38ba8;
  }

  /* A narrow window gives the names the room: first the preview goes, then the dates. */
  @container (width < 720px) {
    .preview,
    .preview.media {
      display: none;
    }
  }

  @container (width < 460px) {
    .when {
      display: none;
    }
  }
</style>
