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

const keptIn = (map: Map<string, string>, ids: Record<string, string>) => ({
  store: {
    get: async (id) => map.get(id),
    put: (id, still) => void map.set(id, still),
    delete: (id) => void map.delete(id),
    ids: async () => [...map.keys()],
  } satisfies KeptStills,
  idOf: (key: string) => ids[key],
});

test("a page's still outlives a restart, under its id and not its window's key", async () => {
  const kept = new Map<string, string>();
  const before = new Stills(async () => "data:a", keptIn(kept, { "browser:1": "page-a" }));
  await before.take("browser:1");
  expect([...kept.keys()]).toEqual(["page-a"]);
  // After the restart the engine counts from 1 again: browser:1 is another page.
  const after = new Stills(() => undefined, keptIn(kept, { "asleep:0": "page-a", "browser:1": "page-b" }));
  expect(after.take("asleep:0")).toBeUndefined();
  expect(await after.picture("asleep:0")).toBe("data:a");
  expect(await after.picture("browser:1")).toBeUndefined();
});

test("a fresh capture wins over the kept still, and a failed one falls back to it", async () => {
  const kept = new Map([["page-a", "data:old"]]);
  const failing = new Stills(async () => undefined, keptIn(kept, { a: "page-a" }));
  expect(await failing.take("a")).toBeUndefined();
  expect(await failing.picture("a")).toBe("data:old");
  expect(await new Stills(async () => "data:new", keptIn(kept, { a: "page-a" })).picture("a")).toBe("data:new");
  expect(kept.get("page-a")).toBe("data:new");
});

test("a window that is no page keeps no still", async () => {
  const kept = new Map<string, string>();
  await new Stills(async () => "data:x", keptIn(kept, {})).take("kitty");
  expect(kept.size).toBe(0);
});

test("pruning forgets the kept stills of pages no longer open or asleep", async () => {
  const kept = new Map([
    ["page-a", "data:a"],
    ["page-b", "data:b"],
  ]);
  const stills = new Stills(() => undefined, keptIn(kept, { b: "page-b" }));
  await stills.prune(new Set(["b"]));
  expect([...kept.keys()]).toEqual(["page-b"]);
});
