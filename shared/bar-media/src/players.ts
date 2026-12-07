/**
 * MPRIS players on the session bus, kept current, and what can be asked of
 * them. A player is any name under `org.mpris.MediaPlayer2.`: mpv with its
 * MPRIS script, Spotify, a browser playing a page's media.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type DbusMatch, ListenedKind, type SystemError } from "@domicile-desktop/sdk/system";

import { MPRIS_PREFIX, type Player, playerOf, propertiesOf } from "./mpris";

const PATH = "/org/mpris/MediaPlayer2";
const ROOT = "org.mpris.MediaPlayer2";
const PLAYER = "org.mpris.MediaPlayer2.Player";

export type MediaDesktop = { readonly dbus: Pick<Dbus, "call" | "match"> };

const allOf = async (domicile: MediaDesktop, name: string, iface: string) =>
  (
    await domicile.dbus.call({
      bus: Bus.Session,
      destination: name,
      path: PATH,
      interface: "org.freedesktop.DBus.Properties",
      member: "GetAll",
      signature: "s",
      body: [iface],
    })
  ).map(({ body }) => propertiesOf(body) ?? {});

/** Every player now, by name. */
export const readPlayers = async (domicile: MediaDesktop): Promise<Result<Player[], SystemError>> => {
  const listed = await domicile.dbus.call({
    bus: Bus.Session,
    destination: "org.freedesktop.DBus",
    path: "/org/freedesktop/DBus",
    interface: "org.freedesktop.DBus",
    member: "ListNames",
  });
  return listed.match({
    Err: async (error) => Err(error),
    Ok: async ({ body: [names] }) => {
      const mpris = (Array.isArray(names) ? names : [])
        .filter((name): name is string => typeof name === "string" && name.startsWith(MPRIS_PREFIX))
        .sort();
      const read = await Promise.all(
        mpris.map(async (name) => {
          // When asked: a read asked before a seek holds where the player was before it.
          const asked = Date.now();
          const [root, player] = await Promise.all([allOf(domicile, name, ROOT), allOf(domicile, name, PLAYER)]);
          // One that went between the listing and the reading is left out.
          return player.match({
            Ok: (properties) => [playerOf(name, root.unwrapOr({}), properties, asked)],
            Err: () => [],
          });
        }),
      );
      return Ok(read.flat());
    },
  });
};

/** Calls `heard` on each signal that matches, until the returned function is called. */
const listen = (domicile: MediaDesktop, match: DbusMatch, heard: (body: readonly unknown[]) => void) => {
  let stopped = false;
  let stop = () => undefined as void;
  void (async () => {
    const matched = await domicile.dbus.match(match);
    await matched.match({
      Err: async (error) => console.error("[media] listening", match, error),
      Ok: async (listening) => {
        stop = listening.stop;
        if (stopped) {
          listening.stop();
          return;
        }
        const reader = listening.items.getReader();
        for (let next = await reader.read(); !next.done && !stopped; next = await reader.read()) {
          // Missed: the compositor restarted, so anything may have changed.
          heard(next.value.kind === ListenedKind.Heard ? next.value.item.body : []);
        }
      },
    });
  })().catch((error: unknown) => console.error("[media] listening", match, error));
  return () => {
    stopped = true;
    stop();
  };
};

/**
 * Calls `onPlayers` with the players now and after each change: a player
 * comes or goes, or one's properties change or it seeks. Changes come in
 * bursts, so a read in flight is followed by one more, not one per change.
 */
export const watchPlayers = (
  domicile: MediaDesktop,
  onPlayers: (players: Result<Player[], SystemError>) => void,
): (() => void) => {
  let stopped = false;
  let reading = false;
  let again = false;
  const reread = async () => {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    try {
      do {
        again = false;
        const players = await readPlayers(domicile);
        if (!stopped) {
          onPlayers(players);
        }
      } while (again && !stopped);
    } finally {
      // A read that throws must not stop every later one.
      reading = false;
    }
  };
  const stops = [
    listen(
      domicile,
      {
        bus: Bus.Session,
        sender: "org.freedesktop.DBus",
        interface: "org.freedesktop.DBus",
        member: "NameOwnerChanged",
      },
      ([name]) => {
        if (typeof name !== "string" || name.startsWith(MPRIS_PREFIX)) {
          reread().catch((error: unknown) => console.error("[media] players", error));
        }
      },
    ),
    // PropertiesChanged and Seeked, from whichever player.
    listen(domicile, { bus: Bus.Session, path: PATH }, () => {
      reread().catch((error: unknown) => console.error("[media] players", error));
    }),
  ];
  reread().catch((error: unknown) => console.error("[media] players", error));
  return () => {
    stopped = true;
    for (const stop of stops) {
      stop();
    }
  };
};

/** Asks player `name` to `member`, such as `PlayPause` or `Next`. */
export const ask = async (
  domicile: MediaDesktop,
  name: string,
  member: string,
  signature = "",
  body: readonly unknown[] = [],
): Promise<void> => {
  const asked = await domicile.dbus.call({
    bus: Bus.Session,
    destination: name,
    path: PATH,
    interface: PLAYER,
    member,
    signature,
    body,
  });
  asked.match({ Ok: () => undefined, Err: (error) => console.error("[media]", member, name, error) });
};

/** Moves `player` to `position` microseconds into its track. */
export const seek = (domicile: MediaDesktop, player: Player, position: number) =>
  player.track === undefined
    ? Promise.resolve()
    : ask(domicile, player.name, "SetPosition", "ox", [player.track, Math.round(position)]);
