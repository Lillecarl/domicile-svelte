<!--
  What plays now on the bar, from any MPRIS player: shown while a player has
  a track, with play or pause. A click opens the panel; a middle click plays
  or pauses, and the wheel skips. The player shown is the one that started
  playing last, or the one chosen in the panel.
-->
<script lang="ts">
  import { BarItem, BarPanel, ChangeToast } from "@domicile-svelte/bar";
  import { useDomicile } from "@domicile-svelte/svelte";
  import { mdMusic, mdPause, mdPlay } from "@domicile-svelte/theme/glyphs";

  import MediaPanel from "./MediaPanel.svelte";
  import { following, type Player, trackText } from "./mpris";
  import { ask, watchPlayers } from "./players";

  const {
    onclose,
    toasts = false,
  }: {
    /** The panel closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
    /** A toast names each new track. */
    toasts?: boolean;
  } = $props();

  const domicile = useDomicile();
  let players = $state.raw<Player[]>([]);
  let chosen = $state<string>();
  const player = $derived(players.find(({ name }) => name === chosen));
  // A player with no title yet is unknown, so it keeps the last track.
  const track = $derived(player === undefined || player.title === "" ? undefined : trackText(player));

  $effect(() =>
    watchPlayers(domicile, (read) =>
      read.match({
        Ok: (now) => {
          chosen = following(chosen, players, now);
          players = now;
        },
        Err: (error) => console.error("[media] players", error),
      }),
    ),
  );

  const press = (member: "PlayPause" | "Next" | "Previous") => {
    if (player !== undefined) {
      void ask(domicile, player.name, member);
    }
  };
  /** Play or pause the player shown. */
  export const playPause = () => press("PlayPause");
  export const next = () => press("Next");
  export const previous = () => press("Previous");

  let shown = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    shown = false;
    onclose?.();
  };
</script>

{#if player !== undefined}
  <span class="media" bind:this={item}>
    <BarItem
      title={`${player.identity}: ${trackText(player)}`}
      expanded={shown}
      onclick={() => (shown ? shut() : (shown = true))}
      onauxclick={(event) => event.button === 1 && playPause()}
      onwheel={(event) => (event.deltaY > 0 ? next() : previous())}
    >
      <span class="icon" role="img" aria-label={player.status === "Playing" ? "Playing" : "Paused"}>
        {player.status === "Playing" ? mdPause : mdPlay}
      </span>
      <span class="track">{trackText(player)}</span>
    </BarItem>
  </span>
{/if}

{#if shown && player !== undefined}
  <BarPanel {item} label="Media" width="360px" onclose={shut}>
    <MediaPanel {player} {players} onchoose={(name) => (chosen = name)} />
  </BarPanel>
{/if}

{#if toasts}
  <ChangeToast value={track} icon={() => mdMusic} text={(text) => text} />
{/if}

<style>
  .media {
    display: inline-flex;
  }

  .track {
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
