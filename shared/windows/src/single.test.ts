import { describe, expect, test } from "bun:test";

import { paid } from "@domicile-svelte/svelte";

import { type Owed, payable } from "./layout";
import * as S from "./single";

type Window = {
  key: string;
  app?: string;
  alreadyOpen?: boolean;
  parent?: string;
  agent?: string;
  float?: boolean;
  pid?: number;
};
type Page = { key: string; opener?: string; agent?: string; float?: boolean };

/** The desktop as the layout reads it: client windows, then pages; a float floats over its parent. */
const envOf = (windows: readonly Window[], pages?: readonly Page[], covered = false): S.Env => {
  const all = [...windows, ...(pages ?? [])];
  return {
    open: {
      tiled: all.filter((each) => each.float !== true).map(({ key }) => key),
      floating: all.filter((each) => each.float === true).map(({ key }) => key),
    },
    natives: new Map(
      windows.map(({ key, app, alreadyOpen, pid }) => [
        key,
        { app: app ?? key, alreadyOpen: alreadyOpen ?? false, pid },
      ]),
    ),
    pages: pages?.map(({ key }) => ({ key, url: `https://${key}`, profile: undefined, kept: true })),
    origins: new Map([
      ...windows.map((each): [string, { parent?: string; agent?: string }] => [
        each.key,
        {
          ...(each.parent === undefined ? {} : { parent: each.parent }),
          ...(each.agent === undefined ? {} : { agent: each.agent }),
        },
      ]),
      ...(pages ?? []).map((each): [string, { opener?: string; agent?: string }] => [
        each.key,
        {
          ...(each.opener === undefined ? {} : { opener: each.opener }),
          ...(each.agent === undefined ? {} : { agent: each.agent }),
        },
      ]),
    ]),
    echoes: (key) => windows.some((each) => each.key === key),
    covered,
  };
};

const covering = (env: S.Env): S.Env => ({ ...env, covered: true });

/** What the input side does at `now`: the windows as they are and the focus report, then a step. */
const step = (single: S.Single, env: S.Env, focused?: string, now = 0) => S.stepped(single, env, focused, now);

const act = <A extends unknown[]>(
  single: S.Single,
  env: S.Env,
  action: (single: S.Single, env: S.Env, ...args: A) => S.Single,
  ...args: A
) => S.acted(single, env, 0, action, ...args);

/** What a step owes, and the step with it paid. */
const pay = (single: S.Single): { owed: readonly Owed[]; single: S.Single } => ({
  owed: payable(single.owed),
  single: paid(single, single.owed.length),
});

const focusOf = (key: string): Owed => ({ kind: "focus", key, warp: false });

/** `a` and `b` open, already there when the shell started, and `b` shown and paid. */
const twoApps = () => {
  const env = envOf([
    { key: "a", alreadyOpen: true },
    { key: "b", alreadyOpen: true },
  ]);
  const single = pay(act(step(S.initial(), env), env, S.show, "b")).single;
  return { env, single: pay(step(single, env, "b")).single };
};

describe("a focus report", () => {
  test("of a window that is not shown never shows it: the shown window takes the keyboard back", () => {
    const { env, single } = twoApps();
    const next = step(single, env, "a");
    expect(next.shown).toBe("b");
    expect(payable(next.owed)).toEqual([focusOf("b")]);
  });

  test("of the shown window, or a dialog over it, is the keyboard where it belongs", () => {
    const { single } = twoApps();
    const env = envOf([
      { key: "a", alreadyOpen: true },
      { key: "b", alreadyOpen: true },
      { key: "d", parent: "b", float: true },
    ]);
    const opened = pay(step(single, env)).single;
    const next = step(opened, env, "d");
    expect(next.shown).toBe("b");
    expect(payable(next.owed)).toEqual([{ kind: "release" }]);
  });

  test("while the shell covers the windows gives the keyboard to the shell, unless it is the shown window's", () => {
    const { env, single } = twoApps();
    const covered = covering(env);
    expect(payable(step(single, covered, "a").owed)).toEqual([{ kind: "shell" }]);
    const away = pay(step(single, covered)).single;
    expect(step(away, covered, "b").owed).toEqual([]);
    expect(step(single, covered, "a").shown).toBe("b");
  });

  test("that is a late echo of an earlier ask changes nothing", () => {
    const { env, single } = twoApps();
    const asked = pay(act(act(single, env, S.show, "a"), env, S.show, "b")).single;
    expect(asked.asked).toEqual(["a", "b"]);
    const echo = step(asked, env, "a");
    expect(echo.shown).toBe("b");
    expect(echo.owed).toEqual([]);
    expect(echo.asked).toEqual(["b"]);
  });

  test("of a window not open yet waits until it is listed", () => {
    const { env, single } = twoApps();
    expect(step(single, env, "c").reported).toBe("b");
  });

  test("of the shell is no window's", () => {
    const { env, single } = twoApps();
    const next = step(single, env, undefined);
    expect(next.shown).toBe("b");
    expect(next.owed).toEqual([]);
  });

  test("never changes what shows, whatever the reports and their order (property)", () => {
    // A fixed seed, so a failure repeats.
    let seed = 7;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const keys = ["a", "b", "c", "d", undefined];
    const env = envOf([
      { key: "a", alreadyOpen: true },
      { key: "b", alreadyOpen: true },
      { key: "c", alreadyOpen: true },
      { key: "d", parent: "a", float: true, alreadyOpen: true },
    ]);
    for (let run = 0; run < 200; run += 1) {
      const start = (["a", "b", "c"] as const)[run % 3];
      let single = pay(act(step(S.initial(), env), env, S.show, start)).single;
      for (let report = 0; report < 30; report += 1) {
        const key = keys[Math.floor(random() * keys.length)];
        const now = random() < 0.3 ? covering(env) : env;
        single = step(single, now, key, report * 50);
        expect(single.shown).toBe(start);
        const owed = payable(single.owed).filter((each) => each.kind === "focus");
        expect(owed.every((each) => each.kind === "focus" && (each.key === start || each.key === "d"))).toBe(true);
        single = pay(single).single;
      }
    }
  });
});

describe("show", () => {
  test("shows a window, first in Recents, and gives it the keyboard", () => {
    const { env, single } = twoApps();
    const next = act(single, env, S.show, "a");
    expect(next.shown).toBe("a");
    expect(next.order).toEqual(["a", "b"]);
    expect(payable(next.owed)).toEqual([focusOf("a")]);
    expect(S.recentFirst([{ key: "b" }, { key: "a" }], next).map(({ key }) => key)).toEqual(["a", "b"]);
  });

  test("of a float shows its parent under it", () => {
    const { single } = twoApps();
    const env = envOf([
      { key: "a", alreadyOpen: true },
      { key: "b", alreadyOpen: true },
      { key: "d", parent: "a", float: true, alreadyOpen: true },
    ]);
    const next = act(step(single, env), env, S.show, "d");
    expect(next.shown).toBe("a");
    expect(payable(next.owed)).toEqual([focusOf("d")]);
  });

  test("of a window that is not open does nothing", () => {
    const { env, single } = twoApps();
    expect(act(single, env, S.show, "gone")).toEqual(single);
  });

  test("owes the keyboard even while the shell still covers the windows: the shell uncovers them next", () => {
    const { env, single } = twoApps();
    expect(payable(act(single, covering(env), S.show, "a").owed)).toEqual([focusOf("a")]);
  });
});

describe("a new window", () => {
  test("is shown when the user opened it", () => {
    const { single } = twoApps();
    const env = envOf([{ key: "a", alreadyOpen: true }, { key: "b", alreadyOpen: true }, { key: "c" }]);
    const next = step(single, env);
    expect(next.shown).toBe("c");
    expect(next.order[0]).toBe("c");
    expect(payable(next.owed)).toEqual([focusOf("c")]);
  });

  test("open before the shell started, or an agent's, is not shown", () => {
    const { single } = twoApps();
    const env = envOf([
      { key: "a", alreadyOpen: true },
      { key: "b", alreadyOpen: true },
      { key: "c", alreadyOpen: true },
      { key: "x", agent: "agent-1" },
    ]);
    const next = step(single, env);
    expect(next.shown).toBe("b");
    expect(next.owed).toEqual([]);
    expect(next.order).toEqual(["b", "a", "c", "x"]);
  });

  test("page is shown once listed, but not at the first listing, nor one the shell opened again, nor an agent's", () => {
    const { single } = twoApps();
    const windows = [
      { key: "a", alreadyOpen: true },
      { key: "b", alreadyOpen: true },
    ];
    const first = pay(step(single, envOf(windows, [{ key: "p" }]))).single;
    expect(first.shown).toBe("b");
    const quiet = pay(act(first, envOf(windows, [{ key: "p" }]), S.quieted, "q")).single;
    const again = step(quiet, envOf(windows, [{ key: "p" }, { key: "q" }, { key: "r", agent: "agent-1" }]));
    expect(again.shown).toBe("b");
    expect(again.owed).toEqual([]);
    const opened = step(
      again,
      envOf(windows, [{ key: "p" }, { key: "q" }, { key: "r", agent: "agent-1" }, { key: "s" }]),
    );
    expect(opened.shown).toBe("s");
    expect(payable(opened.owed)).toEqual([focusOf("s")]);
  });

  test("the shell asked for is shown once it opens", () => {
    const { env, single } = twoApps();
    const wanting = act(single, env, S.want, "own:files:1");
    expect(wanting.shown).toBe("b");
    const opened = act(
      wanting,
      { ...env, open: { ...env.open, tiled: [...env.open.tiled, "own:files:1"] } },
      S.refocus,
    );
    expect(opened.shown).toBe("own:files:1");
  });

  test("dialog over the shown window takes the keyboard and shows over it; one over a hidden window waits", () => {
    const { single } = twoApps();
    const windows = [
      { key: "a", alreadyOpen: true },
      { key: "b", alreadyOpen: true },
    ];
    const over = step(single, envOf([...windows, { key: "d", parent: "b", float: true }]));
    expect(over.shown).toBe("b");
    expect(payable(over.owed)).toEqual([focusOf("d")]);
    const hidden = step(single, envOf([...windows, { key: "e", parent: "a", float: true }]));
    expect(hidden.shown).toBe("b");
    expect(hidden.owed).toEqual([]);
  });
});

describe("a window replaced by its app", () => {
  // Waydroid closes an Android app's window when it is hidden, and opens another at once.
  const replaced = (from: S.Single, gone: string, by: string, now: number, covered = false) => {
    const keep = [{ key: "browser", alreadyOpen: true }];
    const closed = step(from, envOf([...keep], undefined, covered), undefined, now);
    return step(closed, envOf([...keep, { key: by, app: "android" }], undefined, covered), undefined, now + 300);
  };
  const androidShown = () => {
    const env = envOf([
      { key: "browser", alreadyOpen: true },
      { key: "w1", app: "android", alreadyOpen: true },
    ]);
    return pay(act(step(S.initial(), env), env, S.show, "w1")).single;
  };

  test("takes its place in Recents and is not shown when the one it replaces was not", () => {
    const env = envOf([
      { key: "browser", alreadyOpen: true },
      { key: "w1", app: "android", alreadyOpen: true },
    ]);
    const single = pay(act(act(step(S.initial(), env), env, S.show, "w1"), env, S.show, "browser")).single;
    const next = replaced(single, "w1", "w2", 0);
    expect(next.shown).toBe("browser");
    expect(next.order).toEqual(["browser", "w2"]);
    expect(next.owed).toEqual([]);
  });

  test("is shown, and takes the keyboard, when the one it replaces was", () => {
    const next = replaced(androidShown(), "w1", "w2", 0);
    expect(next.shown).toBe("w2");
    expect(payable(next.owed)).toEqual([focusOf("w2")]);
  });

  test("a chain of replacements carries the shown window on", () => {
    const next = replaced(replaced(androidShown(), "w1", "w2", 0), "w2", "w3", 400);
    expect(next.shown).toBe("w3");
  });

  test("under the shell's cover is shown but takes no keyboard", () => {
    const next = replaced(androidShown(), "w1", "w2", 0, true);
    expect(next.shown).toBe("w2");
    expect(payable(next.owed)).toEqual([{ kind: "shell" }]);
  });

  test("past the replacement time is a new window", () => {
    const keep = [{ key: "browser", alreadyOpen: true }];
    const closed = pay(step(androidShown(), envOf(keep), undefined, 0)).single;
    expect(closed.shown).toBeUndefined();
    const next = step(closed, envOf([...keep, { key: "w2", app: "android" }]), undefined, 5000);
    expect(next.shown).toBe("w2");
    expect(next.gone).toEqual([]);
  });
});

describe("the shown window closing", () => {
  test("shows nothing, and the shell takes the keyboard", () => {
    const { single } = twoApps();
    const next = step(single, envOf([{ key: "a", alreadyOpen: true }]));
    expect(next.shown).toBeUndefined();
    expect(next.order).toEqual(["a"]);
    expect(payable(next.owed)).toEqual([{ kind: "shell" }]);
  });

  test("a hidden window closing changes nothing shown", () => {
    const { single } = twoApps();
    const next = step(single, envOf([{ key: "b", alreadyOpen: true }]));
    expect(next.shown).toBe("b");
    expect(next.owed).toEqual([]);
  });
});

describe("the other actions", () => {
  test("move left shows the window shown before; right goes through every window and left goes back", () => {
    const env = envOf([
      { key: "a", alreadyOpen: true },
      { key: "b", alreadyOpen: true },
      { key: "c", alreadyOpen: true },
    ]);
    const single = ["a", "b", "c"].reduce((each, key) => act(each, env, S.show, key), step(S.initial(), env));
    expect(single.order).toEqual(["c", "b", "a"]);
    expect(act(single, env, S.move, "left").shown).toBe("b");
    const right = act(single, env, S.move, "right");
    expect(right.shown).toBe("a");
    expect(act(right, env, S.move, "right").shown).toBe("b");
    expect(act(right, env, S.move, "left").shown).toBe("c");
    expect(act(single, env, S.move, "up")).toEqual(single);
  });

  test("refocus gives the keyboard back to the shown window, or to the shell", () => {
    const { env, single } = twoApps();
    expect(payable(act(single, env, S.refocus).owed)).toEqual([focusOf("b")]);
    const hidden = pay(act(single, env, S.hide)).single;
    expect(payable(act(hidden, env, S.refocus).owed)).toEqual([{ kind: "shell" }]);
  });

  test("a request for the keyboard from a hidden window of no known process is not heard", () => {
    const { env, single } = twoApps();
    expect(payable(act(single, env, S.requested, "b").owed)).toEqual([focusOf("b")]);
    expect(act(single, env, S.requested, "a").owed).toEqual([]);
  });

  describe("the app in front asks for another of its windows", () => {
    const env = envOf([
      { key: "a", alreadyOpen: true, pid: 7 },
      { key: "b", alreadyOpen: true, pid: 7 },
      { key: "c", alreadyOpen: true, pid: 8 },
    ]);
    const inFront = (key: string) => pay(step(act(step(S.initial(), env), env, S.show, key), env, key)).single;

    test("and it shows", () => {
      const next = act(inFront("b"), env, S.requested, "a");
      expect(next.shown).toBe("a");
      expect(payable(next.owed)).toEqual([focusOf("a")]);
    });

    test("but not for a window of another process, or from behind one", () => {
      expect(act(inFront("b"), env, S.requested, "c").shown).toBe("b");
      expect(act(inFront("c"), env, S.requested, "a").shown).toBe("c");
    });

    test("but not under Home, or while the shell has the keyboard", () => {
      expect(act(inFront("b"), covering(env), S.requested, "a").shown).toBe("b");
      expect(act(step(inFront("b"), env, undefined), env, S.requested, "a").shown).toBe("b");
    });

    test("but not once the user has gone to another window, which the desktop has yet to report", () => {
      const going = act(inFront("b"), env, S.show, "a");
      expect(act(going, env, S.requested, "b").shown).toBe("a");
    });

    test("and a focus report alone still shows nothing", () => {
      expect(step(inFront("b"), env, "a").shown).toBe("b");
    });
  });

  test("a page that takes the keyboard while it does not show gives it back", () => {
    const { single } = twoApps();
    const env = envOf(
      [
        { key: "a", alreadyOpen: true },
        { key: "b", alreadyOpen: true },
      ],
      [{ key: "p" }],
    );
    const listed = pay(step(single, env)).single;
    expect(payable(act(listed, env, S.tookKeyboard, "p").owed)).toEqual([focusOf("b")]);
    const onPage = pay(act(listed, env, S.show, "p")).single;
    expect(act(onPage, env, S.tookKeyboard, "p").owed).toEqual([]);
  });

  test("a login resumes on a window, which takes the keyboard only if the shell does not cover it", () => {
    const env = envOf([{ key: "a", alreadyOpen: true }]);
    const start = step(S.initial(), env);
    const covered = act(start, covering(env), S.resumed, "a");
    expect(covered.shown).toBe("a");
    expect(covered.owed).toEqual([]);
    expect(payable(act(start, env, S.resumed, "a").owed)).toEqual([focusOf("a")]);
    expect(act(start, env, S.resumed, "gone").shown).toBeUndefined();
  });

  test("hide shows nothing; hiding a window that is not shown does nothing", () => {
    const { env, single } = twoApps();
    expect(act(single, env, S.hide, "a")).toEqual(single);
    const hidden = act(single, env, S.hide);
    expect(hidden.shown).toBeUndefined();
    expect(hidden.order).toEqual(["b", "a"]);
  });

  test("the same handoff twice in a row is owed once", () => {
    const { env, single } = twoApps();
    expect(act(act(single, env, S.refocus), env, S.refocus).owed).toEqual([focusOf("b")]);
  });

  test("renamed carries a window's place, and its being shown, to its new key", () => {
    const { env, single } = twoApps();
    const next = S.renamed(single, env, "b", "b2");
    expect(next.shown).toBe("b2");
    expect(next.order).toEqual(["b2", "a"]);
  });

  test("restored puts the last session's order first", () => {
    const { env, single } = twoApps();
    expect(S.restored(single, env, ["a", "b"]).order).toEqual(["a", "b"]);
  });

  test("a window of the last session that opens after the restore takes its place there", () => {
    const pages = [{ key: "p" }, { key: "q" }];
    const env = envOf([], pages);
    const start = act(step(S.initial(), env), env, S.restored, ["p", "w", "q"]);
    const late = step(start, envOf([{ key: "w", alreadyOpen: true }], pages));
    expect(late.order).toEqual(["p", "w", "q"]);
    expect(late.shown).toBeUndefined();
  });

  test("fullscreen follows the shown window and drops a closed one", () => {
    const { env, single } = twoApps();
    const full = act(single, env, S.toggleFullscreen);
    expect(full.fullscreen).toEqual(["b"]);
    expect(step(full, envOf([{ key: "a", alreadyOpen: true }])).fullscreen).toEqual([]);
  });
});

describe("ownToReuse", () => {
  const own = [
    { key: "own:files:1", kind: "files", start: "" },
    { key: "own:media:2", kind: "media", start: "" },
  ];

  test("an app opened again shows its open window", () => {
    expect(S.ownToReuse(own, "media", "")).toBe("own:media:2");
  });

  test("another start, or an app not open, opens a new window", () => {
    expect(S.ownToReuse(own, "files", "Pictures")).toBeUndefined();
    expect(S.ownToReuse(own, "settings", "")).toBeUndefined();
  });
});
