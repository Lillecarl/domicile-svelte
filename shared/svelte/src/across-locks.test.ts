import { expect, test } from "bun:test";

import { acrossLocks } from "./across-locks";

const fakeSession = (locked: boolean | undefined) => {
  const listeners = new Set<() => void>();
  return {
    locked,
    on: (_event: "idlechange" | "lockchange", listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: boolean) {
      this.locked = next;
      for (const listener of listeners) {
        listener();
      }
    },
    listeners,
  };
};

const counted = () => {
  const watch = { starts: 0, stops: 0 };
  return {
    watch,
    start: (onValue: (value: number) => void) => {
      watch.starts += 1;
      onValue(watch.starts);
      return () => {
        watch.stops += 1;
      };
    },
  };
};

test("an unlock starts the watch again, so a read refused while locked is read anew", () => {
  const session = fakeSession(false);
  const { watch, start } = counted();
  const heard: number[] = [];
  acrossLocks(session, start)((value) => heard.push(value));
  session.set(true);
  expect(watch).toEqual({ starts: 1, stops: 0 });
  session.set(false);
  expect(watch).toEqual({ starts: 2, stops: 1 });
  expect(heard).toEqual([1, 2]);
});

test("a desk that starts locked reads again at its first unlock", () => {
  const session = fakeSession(true);
  const { watch, start } = counted();
  acrossLocks(session, start)(() => undefined);
  session.set(false);
  expect(watch).toEqual({ starts: 2, stops: 1 });
});

test("lock state the compositor has not given yet starts nothing again", () => {
  const session = fakeSession(undefined);
  const { watch, start } = counted();
  acrossLocks(session, start)(() => undefined);
  session.set(false);
  expect(watch).toEqual({ starts: 1, stops: 0 });
});

test("stopping stops the watch and stops hearing the lock", () => {
  const session = fakeSession(false);
  const { watch, start } = counted();
  const stop = acrossLocks(session, start)(() => undefined);
  stop();
  expect(watch).toEqual({ starts: 1, stops: 1 });
  expect(session.listeners.size).toBe(0);
});
