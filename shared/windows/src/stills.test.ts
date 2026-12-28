import { expect, test } from "bun:test";

import { type KeptStills, Stills } from "./stills.svelte";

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

const keptIn = (map = new Map<string, string>()): KeptStills => ({
  get: async (key) => map.get(key),
  put: (key, still) => void map.set(key, still),
  delete: (key) => void map.delete(key),
  keys: async () => [...map.keys()],
});

test("a still outlives a reload, for a window that cannot draw one yet", async () => {
  const kept = new Map<string, string>();
  const before = new Stills(async () => "data:a", keptIn(kept));
  await before.take("a");
  const after = new Stills(() => undefined, keptIn(kept));
  expect(after.take("a")).toBeUndefined();
  expect(await after.picture("a")).toBe("data:a");
  expect(after.latest("a")).toBe("data:a");
});

test("a capture that fails after a reload gives the kept still as a picture, not as a take", async () => {
  const after = new Stills(async () => undefined, keptIn(new Map([["a", "data:a"]])));
  expect(await after.take("a")).toBeUndefined();
  expect(await after.picture("a")).toBe("data:a");
});

test("a window that wakes under a new key keeps its still", async () => {
  const kept = new Map([["asleep", "data:a"]]);
  const stills = new Stills(() => undefined, keptIn(kept));
  await stills.rename("asleep", "woken");
  expect(await stills.picture("woken")).toBe("data:a");
  expect([...kept.keys()]).toEqual(["woken"]);
});

test("pruning forgets the kept stills of closed windows", async () => {
  const kept = new Map([
    ["a", "data:a"],
    ["b", "data:b"],
  ]);
  const stills = new Stills(() => undefined, keptIn(kept));
  await stills.prune(new Set(["b"]));
  expect([...kept.keys()]).toEqual(["b"]);
  expect(await stills.picture("a")).toBeUndefined();
});
