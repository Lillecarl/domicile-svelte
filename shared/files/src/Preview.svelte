<!--
  What the file under the cursor holds: an image, a video, a song or a PDF
  the browser draws, else the engine's preview of its text, folder or tags.
-->
<script lang="ts">
  import { type FilePreview, FilePreviewKind, previewFile } from "@domicile-desktop/sdk/file-preview";
  import { after, useDomicile } from "@domicile-svelte/svelte";

  import { homeUrl, type MediaKind, mediaOf, readable } from "./media";
  import { type Entry, joined } from "./paths";

  const {
    folder,
    home,
    entry,
  }: {
    /** The folder shown, and the home it is under; `""` while neither is known. */
    folder: string;
    home: string;
    entry: Entry | undefined;
  } = $props();

  const domicile = useDomicile();
  const { files } = domicile;
  let preview = $state.raw<FilePreview>();

  $effect(() => {
    const path = entry === undefined || folder === "" ? undefined : joined(folder, entry.name);
    if (path === undefined) {
      preview = undefined;
      return;
    }
    let live = true;
    previewFile(domicile, path)
      .then((got) => live && (preview = got))
      .catch((error: unknown) => console.error("[files] previewing", path, error));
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
    const cancel = after(MEDIA_AFTER_MS, () => {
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
            Err: (error) => console.error("[files] reading", path, error),
          }),
        )
        .catch((error: unknown) => console.error("[files] reading", path, error));
    });
    return () => {
      live = false;
      cancel();
      if (url !== undefined) {
        URL.revokeObjectURL(url);
      }
    };
  });
</script>

{#if entry !== undefined && media !== undefined}
  <aside class="preview media" aria-label="Preview of {entry.name}">
    {#if media.kind === "image"}
      <img src={media.url} alt={entry.name} />
    {:else if media.kind === "video"}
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
        <p>{preview.tags.title ?? entry.name}</p>
        <p class="dim">{[preview.tags.artist, preview.tags.album].filter(Boolean).join(" · ")}</p>
      {/if}
      <audio src={media.url} controls preload="metadata"></audio>
    {:else if media.kind === "pdf"}
      <iframe src={media.url} title={entry.name}></iframe>
    {:else if media.kind === "unserved"}
      <p class="dim">Previewed only in your home, outside hidden folders</p>
    {/if}
  </aside>
{:else if preview !== undefined && entry !== undefined}
  <aside class="preview" aria-label="Preview of {entry.name}">
    {#if preview.kind === FilePreviewKind.Text}
      <pre>{preview.text}</pre>
    {:else if preview.kind === FilePreviewKind.Directory}
      <ul>
        {#each preview.entries as name (name)}<li>{name}</li>{/each}
      </ul>
    {:else if preview.kind === FilePreviewKind.Audio}
      {#if preview.tags.cover !== undefined}<img src={preview.tags.cover} alt="" />{/if}
      <p>{preview.tags.title ?? entry.name}</p>
      <p class="dim">{[preview.tags.artist, preview.tags.album].filter(Boolean).join(" · ")}</p>
    {:else}
      <p class="dim">No preview</p>
    {/if}
  </aside>
{/if}

<style>
  /* Fixed, so a PDF viewer's own width does not widen it. */
  .preview {
    flex: 0 0 40%;
    min-width: 0;
    padding: 8px;
    overflow: auto;
    border-left: 1px solid var(--ui-global-light-background);
  }

  .preview pre {
    margin: 0;
    font: 12px var(--ui-font);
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
    color: var(--ui-global-dark-foreground);
  }

  /* A narrow window gives the names the room. */
  @container (width < 720px) {
    .preview,
    .preview.media {
      display: none;
    }
  }
</style>
