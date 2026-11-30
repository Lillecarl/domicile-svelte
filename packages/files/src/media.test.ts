import { expect, test } from "bun:test";

import { mediaOf } from "./media";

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
