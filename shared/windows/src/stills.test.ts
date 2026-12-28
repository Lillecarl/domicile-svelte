import { expect, test } from "bun:test";

import { Stills } from "./stills.svelte";

const capturing = () => {
  const asked: string[] = [];
  const answers = new Map<string, (still: string | undefined) => void>();
  const stills = new Stills((key) => {
    asked.push(key);
    return new Promise((resolve) => answers.set(key, resolve));
  });
  return { stills, asked, answer: (key: string, still: string | undefined) => answers.get(key)?.(still) };
};

test("a still asked for again before it comes is the same capture", async () => {
  const { stills, asked, answer } = capturing();
  const first = stills.take("a");
  expect(stills.take("a")).toBe(first);
  expect(asked).toEqual(["a"]);
  answer("a", "data:a");
  expect(await first).toBe("data:a");
  expect(stills.latest("a")).toBe("data:a");
});

test("the newest still is the one being taken, or else the latest", async () => {
  const { stills, answer } = capturing();
  expect(stills.newest("a")).toBeUndefined();
  const taking = stills.take("a");
  expect(stills.newest("a")).toBe(taking);
  answer("a", "data:a");
  await taking;
  expect(await stills.newest("a")).toBe("data:a");
});

test("a capture that fails keeps the latest still", async () => {
  const { stills, answer } = capturing();
  const first = stills.take("a");
  answer("a", "data:a");
  await first;
  const second = stills.take("a");
  answer("a", undefined);
  await second;
  expect(stills.latest("a")).toBe("data:a");
});

test("a closed window's stills are forgotten", async () => {
  const { stills, answer } = capturing();
  const taking = stills.take("a");
  answer("a", "data:a");
  await taking;
  stills.keepOnly(new Set(["b"]));
  expect(stills.latest("a")).toBeUndefined();
});
