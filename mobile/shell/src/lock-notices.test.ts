import { describe, expect, test } from "bun:test";

import {
  appModes,
  type Arrived,
  lockCards,
  type LockMode,
  readNotifiers,
  unseenFrom,
  withAppMode,
  withNotifiers,
  withText,
} from "./lock-notices";

const mail = (key: string, time: number, extra: Partial<Arrived> = {}): Arrived => ({
  key,
  app: "Mail",
  title: `from ${key}`,
  text: `words of ${key}`,
  time,
  ...extra,
});
const choice = (mode: LockMode, ...lines: string[]) => ({ mode, apps: appModes(lines) });

describe("lockCards", () => {
  test("each mode shows no more than it says", () => {
    const came = [mail("ann", 10)];
    expect(lockCards(came, 0, choice("none"))).toEqual([]);
    expect(lockCards(came, 0, choice("app"))).toEqual([{ key: "app:Mail", app: "Mail", time: 10, count: 1 }]);
    expect(lockCards(came, 0, choice("title"))).toEqual([
      { key: "ann", app: "Mail", time: 10, count: 1, title: "from ann" },
    ]);
    expect(lockCards(came, 0, choice("text"))).toEqual([
      { key: "ann", app: "Mail", time: 10, count: 1, title: "from ann", text: "words of ann" },
    ]);
  });

  test("an app's own mode wins, more or less than the rest's", () => {
    const came = [mail("ann", 10), mail("bob", 20, { app: "Bank" }), mail("cat", 30, { app: "Clock" })];
    const cards = lockCards(came, 0, choice("app", "none Bank", "title Clock"));
    expect(cards.map(({ app, title }) => [app, title])).toEqual([
      ["Clock", "from cat"],
      ["Mail", undefined],
    ]);
  });

  test("an app that shows its name alone has one card, with the newest's time", () => {
    const came = [mail("ann", 10), mail("bob", 30), mail("cat", 20)];
    expect(lockCards(came, 0, choice("app"))).toEqual([{ key: "app:Mail", app: "Mail", time: 30, count: 3 }]);
  });

  test("a private window's shows its app alone in every mode", () => {
    const cards = lockCards([mail("ann", 10, { secret: true })], 0, choice("text", "text Mail"));
    expect(cards).toEqual([{ key: "app:Mail", app: "Mail", time: 10, count: 1 }]);
  });

  test("one whose title the lock keeps shows its app", () => {
    const cards = lockCards([{ key: "sms", app: "Messages", time: 10 }], 0, choice("text"));
    expect(cards).toEqual([{ key: "app:Messages", app: "Messages", time: 10, count: 1 }]);
  });

  test("what came before the lock stays out, and the newest is first", () => {
    const came = [mail("old", 9), mail("ann", 10), mail("bob", 20)];
    expect(lockCards(came, 10, choice("title")).map(({ key }) => key)).toEqual(["bob", "ann"]);
  });
});

describe("unseenFrom", () => {
  const since = unseenFrom([mail("old", 9), mail("seen", 12)], 500);
  const keys = (...came: Arrived[]) => lockCards(came, since, choice("title")).map(({ key }) => key);

  test("what was there at the lock stays out", () => {
    expect(keys(mail("old", 9), mail("seen", 12))).toEqual([]);
  });

  test("one that came after the lock and before the shell heard of it is in", () => {
    expect(keys(mail("seen", 12), mail("between", 499))).toEqual(["between"]);
  });

  test("with nothing there all that comes is in, and with no list yet nothing older than now", () => {
    expect(unseenFrom([], 500)).toBe(1);
    expect(unseenFrom(undefined, 500)).toBe(500);
  });
});

describe("appModes", () => {
  test("reads a mode and a name with spaces, and leaves out what is neither", () => {
    expect([...appModes(["title Google Play", "loud Mail", "app", " none  Bank "])]).toEqual([
      ["Google Play", "title"],
      ["Bank", "none"],
    ]);
  });

  test("sets one app's, sets it again, and hands it back", () => {
    const set = withAppMode(["none Bank"], "Mail", "title");
    expect(set).toEqual(["none Bank", "title Mail"]);
    expect(withAppMode(set, "Mail", "text")).toEqual(["none Bank", "text Mail"]);
    expect(withAppMode(set, "Mail", undefined)).toEqual(["none Bank"]);
  });
});

test("a text read after it was heard takes its place and keeps its time", () => {
  const heard = withText([], { key: "/SMS/1", app: "Messages", time: 10 });
  expect(withText(heard, { key: "/SMS/1", app: "Messages", title: "Ann", text: "hi", time: 12 })).toEqual([
    { key: "/SMS/1", app: "Messages", title: "Ann", text: "hi", time: 10 },
  ]);
});

test("the names apps notify under are kept once, and nothing new changes nothing", () => {
  const known = withNotifiers([], ["Mail", "", "Mail", "Clock"]);
  expect(known).toEqual(["Mail", "Clock"]);
  expect(withNotifiers(known, ["Clock"])).toBe(known);
  expect(readNotifiers(JSON.stringify(known))).toEqual(["Mail", "Clock"]);
  expect(readNotifiers("{")).toEqual([]);
  expect(readNotifiers(null)).toEqual([]);
});
