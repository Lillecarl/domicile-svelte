<!--
  The photos and videos in the home, newest first by day. A tap opens one
  full screen; a swipe goes to the next or the one before; Back closes it.
  The engine streams each file from domicile://home/ by ranges, so a long
  video loads only what plays.
-->
<script lang="ts">
  import { FileType } from "@domicile-desktop/sdk/system";
  import { homeUrl } from "@domicile-svelte/files/media";
  import { trashArgv } from "@domicile-svelte/files/paths";
  import { useBack, useDomicile } from "@domicile-svelte/svelte";
  import { mdClose, mdImageMultiple, mdPlay, mdTrashCanOutline } from "@domicile-svelte/theme/glyphs";
  import { untrack } from "svelte";

  import { byDay, FOLDERS, type Shot, shotOf, takenAt } from "./library";

  const {
    gio = "gio",
    active,
    ontitle,
    onfocus,
  }: {
    /** The gio program that moves a file to the trash: a path, or a name on PATH. */
    gio?: string;
    /** Whether it has the keyboard. */
    active: boolean;
    ontitle: (title: string) => void;
    onclose?: () => void;
    onfocus: () => void;
  } = $props();

  const { files, processes } = useDomicile();

  // How many folders deep under each of FOLDERS: Pictures/Camera is one.
  const DEPTH = 3;

  let home = $state("");
  let shots = $state.raw<readonly Shot[]>([]);
  let scanned = $state(false);
  let problem = $state<string>();
  let reread = $state(0);
  /** The shot shown full screen, by its place in `ordered`. */
  let viewing = $state<number>();

  const days = $derived(byDay(shots, Date.now()));
  const ordered = $derived(days.flatMap((day) => day.shots));
  const urlOf = (shot: Shot) => homeUrl(shot.path, home) ?? "";

  $effect(() => untrack(() => ontitle("Media")));

  $effect(() => {
    files
      .stat(".")
      .then((stat) =>
        stat.match({
          Ok: ({ realPath }) => (home = realPath ?? "/"),
          Err: (error) => (problem = error.message),
        }),
      )
      .catch((error: unknown) => (problem = String(error)));
  });

  const walk = async (folder: string, depth: number): Promise<Shot[]> => {
    const listed = await files.readDir(folder);
    return listed.match<Promise<Shot[]>>({
      // A folder that is not there holds nothing.
      Err: async () => [],
      Ok: async (all) =>
        (
          await Promise.all(
            all
              .filter(({ name }) => !name.startsWith("."))
              .map(async ({ name, fileType }): Promise<Shot[]> => {
                const path = `${folder}/${name}`;
                if (fileType === FileType.Directory) {
                  return depth > 0 ? walk(path, depth - 1) : [];
                }
                if (shotOf(path, 0) === undefined) {
                  return [];
                }
                const stat = await files.stat(path);
                const modified = stat.match({ Ok: (info) => info.modifiedMs ?? 0, Err: () => 0 });
                const shot = shotOf(path, takenAt(name, modified));
                return shot === undefined ? [] : [shot];
              }),
          )
        ).flat(),
    });
  };

  // Each time it comes to the front, so a photo the camera just took shows.
  $effect(() => {
    if (home === "" || !active) {
      return;
    }
    void reread;
    let live = true;
    Promise.all(FOLDERS.map((folder) => walk(`${home}/${folder}`, DEPTH)))
      .then((found) => {
        if (live) {
          shots = found.flat();
          scanned = true;
        }
      })
      .catch((error: unknown) => live && (problem = String(error)));
    return () => {
      live = false;
    };
  });

  const backButton = useBack();
  $effect(() => {
    if (backButton !== undefined && active) {
      return backButton.take(() => {
        if (viewing === undefined) {
          return false;
        }
        viewing = undefined;
        return true;
      });
    }
  });

  const trash = async (shot: Shot) => {
    const ran = await processes.run([gio, ...trashArgv([shot.path]).slice(1)]);
    problem = ran.match({
      Ok: ({ code, stderr }) => (code === 0 ? undefined : stderr.trim() || "gio trash failed"),
      Err: (error) => `${gio}: ${error.message}`,
    });
    if (problem !== undefined) {
      return;
    }
    shots = shots.filter((each) => each.path !== shot.path);
    viewing = ordered.length === 0 ? undefined : Math.min(viewing ?? 0, ordered.length - 1);
    reread += 1;
  };

  // The strip opens on the shot tapped; after that, where it rests says which shows.
  const strip = (element: HTMLElement) => {
    element.scrollLeft = (untrack(() => viewing) ?? 0) * element.clientWidth;
  };
  const rested = (event: Event) => {
    const element = event.currentTarget as HTMLElement;
    viewing = Math.round(element.scrollLeft / element.clientWidth);
  };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (any press in the app activates its window) -->
<div class="media" onfocusin={onfocus} onpointerdown={onfocus}>
  {#if scanned && ordered.length === 0}
    <div class="empty">
      <span class="glyph" aria-hidden="true">{mdImageMultiple}</span>
      <span>No photos or videos in Pictures, Videos or DCIM</span>
    </div>
  {:else}
    <div class="days">
      {#each days as day (day.key)}
        <h2>{day.label}</h2>
        <div class="grid">
          {#each day.shots as shot (shot.path)}
            <button type="button" class="cell" aria-label={shot.name} onclick={() => (viewing = ordered.indexOf(shot))}>
              {#if shot.kind === "image"}
                <img src={urlOf(shot)} alt="" loading="lazy" decoding="async" />
              {:else}
                <video src="{urlOf(shot)}#t=0.1" preload="metadata" muted></video>
                <span class="play" aria-hidden="true">{mdPlay}</span>
              {/if}
            </button>
          {/each}
        </div>
      {/each}
    </div>
  {/if}

  {#if problem !== undefined}
    <p class="problem" role="alert">{problem}</p>
  {/if}

  {#if viewing !== undefined && ordered[viewing] !== undefined}
    {const shown = $derived(ordered[viewing])}
    <div class="viewer" role="dialog" aria-label={shown.name}>
      <header>
        <button type="button" aria-label="Close" onclick={() => (viewing = undefined)}>{mdClose}</button>
        <span class="name">{shown.name}</span>
        <button type="button" aria-label="Move to the trash" onclick={() => void trash(shown)}>
          {mdTrashCanOutline}
        </button>
      </header>
      <div class="strip" {@attach strip} onscrollend={rested}>
        {#each ordered as shot, index (shot.path)}
          <div class="slide">
            {#if Math.abs(index - viewing) > 1}
              <!-- Only the shown one and its neighbours load. -->
            {:else if shot.kind === "image"}
              <img src={urlOf(shot)} alt={shot.name} decoding="async" />
            {:else if index === viewing}
              <video src={urlOf(shot)} controls playsinline preload="metadata"></video>
            {:else}
              <video src="{urlOf(shot)}#t=0.1" preload="metadata" muted></video>
            {/if}
          </div>
        {/each}
      </div>
      <footer>{viewing + 1} / {ordered.length}</footer>
    </div>
  {/if}
</div>

<style>
  .media {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--ui-global-normal-background);
    color: var(--ui-global-normal-foreground);
    font: var(--ui-text) var(--ui-font);
  }

  .days {
    height: 100%;
    overflow-y: auto;
    padding: 0 4px 16px;
    box-sizing: border-box;
  }

  h2 {
    margin: 16px 8px 8px;
    color: var(--ui-accent-normal);
    font-size: var(--ui-text-small);
    font-weight: bold;
    text-transform: uppercase;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    gap: 2px;
  }

  .cell {
    position: relative;
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    overflow: hidden;
    background: var(--ui-global-light-background);
  }

  .cell img,
  .cell video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .play {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: white;
    font-size: calc(var(--ui-icon) * 1.5);
    text-shadow: 0 0 6px black;
  }

  .empty {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 12px;
    height: 100%;
    padding: 24px;
    color: var(--ui-global-dark-foreground);
    text-align: center;
  }

  .glyph {
    font-size: calc(var(--ui-icon) * 2);
  }

  .problem {
    position: absolute;
    inset: auto 8px 8px;
    margin: 0;
    padding: 8px;
    border-radius: 6px;
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }

  .viewer {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: black;
    color: white;
  }

  header,
  footer {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: center;
    padding: 4px;
  }

  footer {
    justify-content: center;
    min-height: var(--ui-row);
  }

  header button {
    min-width: var(--ui-target);
    min-height: var(--ui-target);
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font-size: var(--ui-icon);
  }

  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .strip {
    display: flex;
    flex: 1;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }

  .slide {
    display: grid;
    flex: none;
    /* An auto track ignores max-height: 100%: a portrait video then runs under
       the footer and hides its own controls. */
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    width: 100%;
    height: 100%;
    scroll-snap-align: center;
    scroll-snap-stop: always;
  }

  .slide img,
  .slide video {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }
</style>
