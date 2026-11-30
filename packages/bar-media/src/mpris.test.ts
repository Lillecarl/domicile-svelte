import { describe, expect, test } from "bun:test";

import { following, type Player, playerOf, positionAt, timeText, trackText } from "./mpris";

const v = (signature: string, value: unknown) => ({ signature, value });

const mpv = playerOf(
  "org.mpris.MediaPlayer2.mpv",
  { Identity: v("s", "mpv Media Player") },
  {
    PlaybackStatus: v("s", "Playing"),
    Position: v("x", 5_000_000),
    Rate: v("d", 1),
    CanSeek: v("b", true),
    CanGoNext: v("b", false),
    Metadata: v("a{sv}", {
      "xesam:title": v("s", "Song"),
      "xesam:artist": v("as", ["One", "Two"]),
      "xesam:album": v("s", "Album"),
      "mpris:length": v("x", 200_000_000),
      "mpris:trackid": v("o", "/org/mpv/Track/1"),
      "mpris:artUrl": v("s", "https://example.com/cover.jpg"),
    }),
  },
  1000,
);

const as = (name: string, status: Player["status"]): Player => ({ ...mpv, name, status });

describe("playerOf", () => {
  test("reads the track and what the player can do", () => {
    expect(mpv).toMatchObject({
      identity: "mpv Media Player",
      status: "Playing",
      title: "Song",
      artists: ["One", "Two"],
      album: "Album",
      art: "https://example.com/cover.jpg",
      track: "/org/mpv/Track/1",
      length: 200_000_000,
      position: 5_000_000,
      canSeek: true,
      canGoNext: false,
      canPlay: true,
    });
  });

  test("a player with no metadata is named by its bus name", () => {
    const bare = playerOf("org.mpris.MediaPlayer2.foo.instance2", {}, {}, 0);
    expect(bare).toMatchObject({ identity: "foo.instance2", status: "Stopped", title: "", length: undefined });
    expect(trackText(bare)).toBe("foo.instance2");
  });
});

test("a playing track moves on, and stops at its end", () => {
  expect(positionAt(mpv, 3000)).toBe(7_000_000);
  expect(positionAt(mpv, 10_000_000)).toBe(200_000_000);
  expect(positionAt({ ...mpv, status: "Paused" }, 3000)).toBe(5_000_000);
});

describe("following", () => {
  test("one that starts playing is shown", () => {
    const before = [as("a", "Playing"), as("b", "Paused")];
    expect(following("a", before, [as("a", "Playing"), as("b", "Playing")])).toBe("b");
  });

  test("the one shown stays while it is there", () => {
    expect(following("b", [as("a", "Playing"), as("b", "Paused")], [as("a", "Playing"), as("b", "Paused")])).toBe("b");
  });

  test("when the one shown goes, a playing one, then a paused one", () => {
    expect(following("x", [], [as("a", "Stopped"), as("b", "Paused"), as("c", "Playing")])).toBe("c");
    expect(following("x", [as("b", "Paused")], [as("a", "Stopped"), as("b", "Paused")])).toBe("b");
    expect(following(undefined, [], [])).toBeUndefined();
  });
});

test("texts", () => {
  expect(trackText(mpv)).toBe("Song · One, Two");
  expect(timeText(65_000_000)).toBe("1:05");
  expect(timeText(3_725_000_000)).toBe("1:02:05");
});
