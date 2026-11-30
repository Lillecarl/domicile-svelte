import { expect, test } from "bun:test";

import { homeUrl, mediaOf, readable } from "./media";

test("homeUrl serves a file under the home, encoded, and nothing else", () => {
  expect(homeUrl("/home/a/Videos/my film#1.mp4", "/home/a")).toBe("domicile://home/Videos/my%20film%231.mp4");
  expect(homeUrl("/tmp/x.mp4", "/home/a")).toBeUndefined();
  expect(homeUrl("/home/ab/x.mp4", "/home/a")).toBeUndefined();
  expect(homeUrl("/home/a/.cache/x.png", "/home/a")).toBeUndefined();
});

test("readable lets only a small image or PDF into the page", () => {
  expect(readable("image", 1_000_000)).toBe(true);
  expect(readable("pdf", 30_000_000)).toBe(false);
  expect(readable("video", 1_000)).toBe(false);
  expect(readable("image", undefined)).toBe(false);
});

test("mediaOf reads the extension, in any case", () => {
  expect(mediaOf("a.PNG")).toEqual({ kind: "image", mime: "image/png" });
  expect(mediaOf("film.mkv")?.kind).toBe("video");
  expect(mediaOf("song.flac")?.kind).toBe("audio");
  expect(mediaOf("paper.pdf")?.kind).toBe("pdf");
});

test("mediaOf draws nothing for other files, dot files or no extension", () => {
  expect(mediaOf("notes.txt")).toBeUndefined();
  expect(mediaOf(".png")).toBeUndefined();
  expect(mediaOf("Makefile")).toBeUndefined();
});
