import { Err, Ok, type Result } from "@cprussin/option-result";
import { Listened, type SystemError, SystemErrorKind, type Watch } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";

import {
  failedOnce,
  followPreferences,
  type Preferences,
  preferencesOf,
  preferencesSaver,
  preferencesText,
} from "./preferences";

const FILE = "/home/u/.local/state/domicile-svelte/preferences.json";
const error = (kind: SystemErrorKind): SystemError => ({ kind, message: String(kind) }) as SystemError;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

type Pending<T> = { resolve: (value: T) => void };

/** A `files` whose reads and watches answer when the test says. */
const fakeFiles = () => {
  const calls: string[] = [];
  const reads: Pending<Result<string, SystemError>>[] = [];
  const watches: Pending<Result<Watch, SystemError>>[] = [];
  const files = {
    readText: (path: string) =>
      new Promise<Result<string, SystemError>>((resolve) => {
        calls.push(`read ${path}`);
        reads.push({ resolve });
      }),
    watch: (path: string) =>
      new Promise<Result<Watch, SystemError>>((resolve) => {
        calls.push(`watch ${path}`);
        watches.push({ resolve });
      }),
  };
  return { files, calls, reads, watches };
};

/** A watch whose events and end the test sends. */
const fakeWatch = () => {
  let controller!: ReadableStreamDefaultController<Listened<string>>;
  let end!: (result: Result<"stopped", SystemError>) => void;
  const stops: string[] = [];
  const watch: Watch = {
    items: new ReadableStream({ start: (c) => (controller = c) }),
    stop: () => {
      stops.push("stop");
      controller.close();
      end(Ok("stopped"));
    },
    ended: new Promise((resolve) => (end = resolve)),
  };
  return {
    watch,
    stops,
    heard: (path: string) => controller.enqueue(Listened.Heard(path)),
    missed: () => controller.enqueue(Listened.Missed()),
    broke: () => {
      controller.close();
      end(Err(error(SystemErrorKind.Locked)));
    },
  };
};

const fakePage = () => {
  const listeners = new Set<() => void>();
  const page = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  } as unknown as Document;
  return { page, listeners, show: () => listeners.forEach((listener) => listener()) };
};

const start = () => {
  const fake = fakeFiles();
  const shown = fakePage();
  const applied: Preferences[] = [];
  const failures: string[] = [];
  const stop = followPreferences(
    fake.files,
    (p) => applied.push(p),
    shown.page,
    (what) => failures.push(what),
  );
  return { ...fake, ...shown, applied, failures, stop };
};

const left = preferencesText({ hand: "left", zoom: false });

test("a value missing, of the wrong type or unparsable is the default", () => {
  expect(preferencesOf(left)).toEqual({ hand: "left", zoom: false });
  expect(preferencesOf('{"version": 1, "hand": "right"}')).toEqual({ hand: "right", zoom: false });
  expect(preferencesOf('{"version": 2, "hand": "left", "later": true}')).toEqual({ hand: "left", zoom: false });
  expect(preferencesOf('{"hand": 1}')).toEqual({ hand: "right", zoom: false });
  expect(preferencesOf("{}")).toEqual({ hand: "right", zoom: false });
  expect(preferencesOf(preferencesText({ hand: "right", zoom: true }))).toEqual({ hand: "right", zoom: true });
  expect(preferencesOf('{"zoom": "true"}')).toEqual({ hand: "right", zoom: false });
  expect(preferencesOf("null")).toEqual({ hand: "right", zoom: false });
  expect(preferencesOf('{"hand": "le')).toEqual({ hand: "right", zoom: false });
});

test("the watch answers before the first read", async () => {
  const run = start();
  await settle();
  expect(run.calls).toEqual(["watch .local/state/domicile-svelte"]);
  run.watches[0]?.resolve(Ok(fakeWatch().watch));
  await settle();
  expect(run.calls).toEqual([
    "watch .local/state/domicile-svelte",
    "read .local/state/domicile-svelte/preferences.json",
  ]);
  run.reads[0]?.resolve(Ok(left));
  await settle();
  expect(run.applied).toEqual([{ hand: "left", zoom: false }]);
});

test("a change to the file reads again; one to another file does not; Missed does", async () => {
  const run = start();
  const watched = fakeWatch();
  run.watches[0]?.resolve(Ok(watched.watch));
  await settle();
  run.reads[0]?.resolve(Ok("{}"));
  await settle();
  watched.heard("/home/u/.local/state/domicile-svelte/session.json");
  watched.heard("/home/u/.local/state/domicile-svelte/preferences.json.domicile-1-2");
  await settle();
  expect(run.reads).toHaveLength(1);
  watched.heard(FILE);
  await settle();
  expect(run.reads).toHaveLength(2);
  run.reads[1]?.resolve(Ok(left));
  await settle();
  watched.missed();
  await settle();
  expect(run.reads).toHaveLength(3);
  expect(run.applied).toEqual([
    { hand: "right", zoom: false },
    { hand: "left", zoom: false },
  ]);
});

test("a failed read keeps the values, and the next change reads them", async () => {
  const run = start();
  const watched = fakeWatch();
  run.watches[0]?.resolve(Ok(watched.watch));
  await settle();
  run.reads[0]?.resolve(Err(error(SystemErrorKind.Locked)));
  await settle();
  expect(run.applied).toEqual([]);
  expect(run.failures).toEqual(["read"]);
  watched.heard(FILE);
  await settle();
  run.reads[1]?.resolve(Ok(left));
  await settle();
  expect(run.applied).toEqual([{ hand: "left", zoom: false }]);
});

test("changes during a read make one more read, and the last text wins", async () => {
  const run = start();
  const watched = fakeWatch();
  run.watches[0]?.resolve(Ok(watched.watch));
  await settle();
  watched.heard(FILE);
  watched.heard(FILE);
  await settle();
  expect(run.reads).toHaveLength(1);
  run.reads[0]?.resolve(Ok("{}"));
  await settle();
  expect(run.reads).toHaveLength(2);
  run.reads[1]?.resolve(Ok(left));
  await settle();
  expect(run.reads).toHaveLength(2);
  expect(run.applied.at(-1)).toEqual({ hand: "left", zoom: false });
});

test("a refused watch still reads, and showing the page watches again", async () => {
  const run = start();
  run.watches[0]?.resolve(Err(error(SystemErrorKind.NotFound)));
  await settle();
  expect(run.reads).toHaveLength(1);
  expect(run.failures).toEqual(["watch"]);
  run.reads[0]?.resolve(Err(error(SystemErrorKind.NotFound)));
  await settle();
  run.show();
  await settle();
  expect(run.watches).toHaveLength(2);
  run.watches[1]?.resolve(Ok(fakeWatch().watch));
  await settle();
  expect(run.reads).toHaveLength(2);
});

test("a watch that broke starts again when the page is shown", async () => {
  const run = start();
  const first = fakeWatch();
  run.watches[0]?.resolve(Ok(first.watch));
  await settle();
  run.reads[0]?.resolve(Ok("{}"));
  first.broke();
  await settle();
  expect(run.failures).toEqual(["watch"]);
  run.show();
  await settle();
  expect(run.watches).toHaveLength(2);
});

test("showing the page with a watch running only reads", async () => {
  const run = start();
  run.watches[0]?.resolve(Ok(fakeWatch().watch));
  await settle();
  run.reads[0]?.resolve(Ok("{}"));
  await settle();
  run.show();
  await settle();
  expect(run.watches).toHaveLength(1);
  expect(run.reads).toHaveLength(2);
});

test("stopping drops a read in flight, stops the watch and stops listening", async () => {
  const run = start();
  const watched = fakeWatch();
  run.watches[0]?.resolve(Ok(watched.watch));
  await settle();
  run.stop();
  run.reads[0]?.resolve(Ok(left));
  await settle();
  expect(run.applied).toEqual([]);
  expect(watched.stops).toEqual(["stop"]);
  expect(run.listeners.size).toBe(0);
});

test("a watch that answers after stopping is stopped at once", async () => {
  const run = start();
  run.stop();
  const late = fakeWatch();
  run.watches[0]?.resolve(Ok(late.watch));
  await settle();
  expect(late.stops).toEqual(["stop"]);
  expect(run.reads).toHaveLength(0);
});

test("showing the page while the first watch starts waits for it before reading", async () => {
  const run = start();
  run.show();
  await settle();
  expect(run.watches).toHaveLength(1);
  expect(run.reads).toHaveLength(0);
  run.watches[0]?.resolve(Ok(fakeWatch().watch));
  await settle();
  expect(run.reads).toHaveLength(1);
});

test("the shell saves only once it has its options, and again on each change", () => {
  const saved: string[] = [];
  const save = preferencesSaver((text) => saved.push(text));
  save(false, { hand: "right", zoom: false });
  expect(saved).toEqual([]);
  save(true, { hand: "left", zoom: false });
  save(true, { hand: "right", zoom: false });
  expect(saved.map(preferencesOf)).toEqual([
    { hand: "left", zoom: false },
    { hand: "right", zoom: false },
  ]);
});

test("each kind of failure is logged once, whatever the error is", () => {
  const logged: unknown[][] = [];
  const failed = failedOnce((...data) => logged.push(data));
  failed("read", error(SystemErrorKind.Locked));
  failed("read", error(SystemErrorKind.Locked));
  failed("read", error(SystemErrorKind.NotFound));
  failed("watch", error(SystemErrorKind.Locked));
  failed("read", null);
  failed("read", undefined);
  failed("read", new TypeError("x"));
  expect(logged).toHaveLength(6);
});
