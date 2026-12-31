import { Ok } from "@cprussin/option-result";
import { Bus, type DbusCall } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";
import { flushSync } from "svelte";

import { nowPlaying } from "./now-playing.svelte";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const v = (signature: string, value: unknown) => ({ signature, value });
const SPOTIFY = "org.mpris.MediaPlayer2.spotify";

// One player, playing; every call is kept, and no signal ever comes.
const desktop = () => {
  const calls: DbusCall[] = [];
  const matches: unknown[] = [];
  const dbus = {
    call: async (call: DbusCall) => {
      calls.push(call);
      if (call.member === "ListNames") return Ok({ signature: "as", body: [["org.freedesktop.DBus", SPOTIFY]] });
      if (call.member === "GetAll" && call.body?.[0] === "org.mpris.MediaPlayer2.Player") {
        return Ok({
          signature: "a{sv}",
          body: [{ PlaybackStatus: v("s", "Playing"), Metadata: v("a{sv}", { "xesam:title": v("s", "Song") }) }],
        });
      }
      return Ok({ signature: "a{sv}", body: [{ Identity: v("s", "Spotify") }] });
    },
    match: async (match: unknown) => {
      matches.push(match);
      return Ok({ stop: () => undefined, items: new ReadableStream() });
    },
  };
  return { calls, matches, domicile: { dbus: dbus as never } };
};

test("follows the playing player, and its keys go to that player", async () => {
  const { calls, matches, domicile } = desktop();
  let playing: ReturnType<typeof nowPlaying> | undefined;
  const stop = $effect.root(() => {
    playing = nowPlaying(domicile);
  });
  flushSync();
  await settle();
  expect(playing?.player).toMatchObject({ name: SPOTIFY, title: "Song", status: "Playing" });

  // Each as Domicile's lock screen readouts have it: a locked desk refuses any other.
  expect(matches).toEqual([
    {
      bus: Bus.Session,
      sender: "org.freedesktop.DBus",
      path: "/org/freedesktop/DBus",
      interface: "org.freedesktop.DBus",
      member: "NameOwnerChanged",
    },
    { bus: Bus.Session, path: "/org/mpris/MediaPlayer2" },
  ]);

  playing?.playPause();
  playing?.next();
  await settle();
  expect(calls.filter(({ member }) => member === "PlayPause" || member === "Next")).toMatchObject([
    { destination: SPOTIFY, interface: "org.mpris.MediaPlayer2.Player", member: "PlayPause" },
    { destination: SPOTIFY, interface: "org.mpris.MediaPlayer2.Player", member: "Next" },
  ]);
  stop();
});
