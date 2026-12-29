import { failed } from "@domicile-svelte/svelte";

import { following, type Player } from "./mpris";
import { ask, type MediaDesktop, watchPlayers } from "./players";

export type NowPlaying = {
  readonly players: readonly Player[];
  /** The player shown: the one that started playing last, or the one chosen. */
  readonly player: Player | undefined;
  choose: (name: string) => void;
  playPause: () => void;
  next: () => void;
  previous: () => void;
};

/**
 * The session's MPRIS players, kept current while the calling component lives,
 * and the one to show. The bar item and the lock screen both follow it.
 */
export const nowPlaying = (domicile: MediaDesktop): NowPlaying => {
  let players = $state.raw<Player[]>([]);
  let chosen = $state<string>();
  const player = $derived(players.find(({ name }) => name === chosen));

  $effect(() =>
    watchPlayers(domicile, (read) =>
      read.match({
        Ok: (now) => {
          chosen = following(chosen, players, now);
          players = now;
        },
        Err: failed("[media] players"),
      }),
    ),
  );

  const press = (member: "PlayPause" | "Next" | "Previous") => {
    if (player !== undefined) {
      void ask(domicile, player.name, member);
    }
  };

  return {
    get players() {
      return players;
    },
    get player() {
      return player;
    },
    choose: (name) => {
      chosen = name;
    },
    playPause: () => press("PlayPause"),
    next: () => press("Next"),
    previous: () => press("Previous"),
  };
};
