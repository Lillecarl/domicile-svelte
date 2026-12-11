<!--
  The player shown: its cover, track, controls and where it is in the track,
  which a drag moves when the player can seek. Below, the other players, to
  show one of them instead.
-->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";
  import { mdMusic, mdPause, mdPlay, mdSkipNext, mdSkipPrevious } from "@domicile-svelte/theme/glyphs";

  import { type Player, positionAt, timeText } from "./mpris";
  import { ask, seek } from "./players";

  const {
    player,
    players,
    onchoose,
  }: {
    player: Player;
    players: readonly Player[];
    onchoose: (name: string) => void;
  } = $props();

  const domicile = useDomicile();

  // The page cannot load file:// addresses, which local players give for a
  // cover: such a one is read, and shown from memory.
  let cover = $state<string>();
  $effect(() => {
    const art = player.art;
    cover = undefined;
    if (art === undefined) {
      return;
    }
    if (!art.startsWith("file://")) {
      cover = art;
      return;
    }
    let url: string | undefined;
    let live = true;
    domicile.files
      .read(decodeURIComponent(new URL(art).pathname))
      .then((read) =>
        read.match({
          Ok: (bytes) => {
            if (live) {
              url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>]));
              cover = url;
            }
          },
          Err: (error) => console.error("[media] cover", art, error),
        }),
      )
      .catch((error: unknown) => console.error("[media] cover", art, error));
    return () => {
      live = false;
      if (url !== undefined) {
        URL.revokeObjectURL(url);
      }
    };
  });

  let now = $state(Date.now());
  $effect(() => {
    const ticking = setInterval(() => (now = Date.now()), 500);
    return () => clearInterval(ticking);
  });
  // While dragged, where it is let go; the player is asked once, then. It
  // stays there until the player is read again after the seek: one read
  // before it still has the old position.
  let dragged = $state<number>();
  let seekedAt = $state<number>();
  $effect(() => {
    if (seekedAt !== undefined && player.readAt > seekedAt) {
      dragged = undefined;
      seekedAt = undefined;
    }
  });
  const at = $derived(
    dragged === undefined
      ? positionAt(player, now)
      : seekedAt === undefined
        ? dragged
        : dragged + Math.max(0, now - seekedAt) * 1000 * (player.status === "Playing" ? player.rate : 0),
  );
</script>

<div class="media">
  <div class="now">
    {#if cover !== undefined}
      <img class="cover" src={cover} alt="" />
    {:else}
      <span class="cover none" aria-hidden="true">{mdMusic}</span>
    {/if}
    <div class="texts">
      <span class="title">{player.title === "" ? player.identity : player.title}</span>
      {#if player.artists.length > 0}<span class="dim">{player.artists.join(", ")}</span>{/if}
      {#if player.album !== ""}<span class="dim">{player.album}</span>{/if}
    </div>
  </div>

  {#if player.length !== undefined}
    <div class="seek">
      <span class="time">{timeText(at)}</span>
      <input
        type="range"
        aria-label="Position in the track"
        min="0"
        max={player.length}
        step="1000000"
        value={at}
        disabled={!player.canSeek || player.track === undefined}
        oninput={(event) => (dragged = Number(event.currentTarget.value))}
        onchange={(event) => {
          dragged = Number(event.currentTarget.value);
          seekedAt = Date.now();
          void seek(domicile, player, dragged);
        }}
      />
      <span class="time">{timeText(player.length)}</span>
    </div>
  {/if}

  <div class="controls">
    <button
      type="button"
      title="Previous"
      aria-label="Previous"
      disabled={!player.canGoPrevious}
      onclick={() => void ask(domicile, player.name, "Previous")}
    >
      {mdSkipPrevious}
    </button>
    <button
      type="button"
      class="play"
      title={player.status === "Playing" ? "Pause" : "Play"}
      aria-label={player.status === "Playing" ? "Pause" : "Play"}
      disabled={player.status === "Playing" ? !player.canPause : !player.canPlay}
      onclick={() => void ask(domicile, player.name, "PlayPause")}
    >
      {player.status === "Playing" ? mdPause : mdPlay}
    </button>
    <button
      type="button"
      title="Next"
      aria-label="Next"
      disabled={!player.canGoNext}
      onclick={() => void ask(domicile, player.name, "Next")}
    >
      {mdSkipNext}
    </button>
  </div>

  {#if players.length > 1}
    <div class="players" role="group" aria-label="Players">
      {#each players as each (each.name)}
        <!-- By its track: two players of one app share a name. -->
        <button
          type="button"
          title={each.identity}
          aria-pressed={each.name === player.name}
          onclick={() => onchoose(each.name)}
        >
          {#if each.status === "Playing"}<span role="img" aria-label="Playing">{`${mdPlay} `}</span>{/if}{each.title ===
          ""
            ? each.identity
            : each.title}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .media {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
  }

  .now {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .cover {
    flex: 0 0 72px;
    width: 72px;
    height: 72px;
    border-radius: 8px;
    object-fit: cover;
  }

  .cover.none {
    display: grid;
    place-items: center;
    font-size: 32px;
    background: var(--ui-global-light-background);
  }

  .texts {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .texts > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-weight: 600;
  }

  .dim {
    color: var(--ui-global-dark-foreground);
  }

  .seek {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .seek input {
    flex: 1;
    accent-color: var(--palette-blue);
  }

  /* Buttons take no font from the page, and the icons are the Nerd Font's. */
  button {
    font-family: inherit;
  }

  .time {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--ui-global-dark-foreground);
  }

  .controls {
    display: flex;
    gap: 16px;
    justify-content: center;
  }

  .controls button {
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    font-size: 20px;
  }

  .controls button:hover:not(:disabled) {
    background: var(--ui-global-light-background);
  }

  .controls .play {
    background: var(--ui-global-light-background);
  }

  .controls button:disabled {
    opacity: 0.4;
  }

  .players {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .players button {
    padding: 4px 10px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 12px;
    background: transparent;
    color: inherit;
  }

  .players button[aria-pressed="true"] {
    border-color: var(--palette-blue);
    color: var(--palette-blue);
  }
</style>
