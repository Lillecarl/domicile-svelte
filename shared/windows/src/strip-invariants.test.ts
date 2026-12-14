import { describe, expect, test } from "bun:test";

import type { Direction } from "./columns";
import * as S from "./strip";
import { problemsOf } from "./strip-invariants";

const screen = (name: string, x = 0): S.Screen => ({ name, room: { x, y: 0, width: 1000, height: 600 } });
const screens = [screen("main"), screen("side", 1000)];

const envOf = (tiled: readonly string[], floating: readonly string[] = []): S.Env => ({
  screens,
  open: { tiled, floating },
  width: 1 / 2,
  presets: [1 / 3, 1 / 2, 2 / 3],
  gap: 0,
  tabWidth: 120,
});

describe("problemsOf", () => {
  test("a whole strip has none", () => {
    const env = envOf(["a", "b"]);
    const strip = S.stepped(S.stepped(S.normalized(S.initial(envOf([])), envOf([])), envOf(["a"]), "a"), env, "b");
    expect(problemsOf(strip, env)).toEqual([]);
  });

  test("names a closed window still placed, an unplaced open one and a parked active one", () => {
    const env = envOf(["a", "b"]);
    const strip = S.stepped(S.stepped(S.normalized(S.initial(envOf([])), envOf([])), envOf(["a"]), "a"), env, "b");
    expect(problemsOf(strip, envOf(["a", "c"]))).toEqual([
      "b is placed but not open",
      "c is open but has no place",
      "b is in a column on workspace 1 but is not a tiled window",
      "the active window b is not open",
      "b is in history but not open",
    ]);
    expect(problemsOf({ ...strip, parked: ["b"] }, env)).toContain("the active window b is parked");
  });
});

/** A small seeded generator, so a failure names the seed that reproduces it. */
const random = (seed: number) => {
  let state = seed >>> 0 || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
  return { next, pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T };
};

const directions: readonly Direction[] = ["left", "right", "up", "down"];

describe("any sequence of input keeps the strip whole", () => {
  for (let seed = 1; seed <= 200; seed++) {
    test(`seed ${seed}`, () => {
      const { next, pick } = random(seed);
      let tiled: string[] = [];
      let floating: string[] = [];
      let made = 0;
      let strip = S.normalized(S.initial(envOf([])), envOf([]));
      const trail: string[] = [];
      for (let at = 0; at < 60; at++) {
        const keys = [...tiled, ...floating];
        const key = keys.length === 0 ? undefined : pick(keys);
        const roll = next();
        let env = envOf(tiled, floating);
        if (roll < 0.2 || keys.length === 0) {
          const opened = `w${++made}`;
          if (next() < 0.2) {
            floating = [...floating, opened];
          } else {
            tiled = [...tiled, opened];
          }
          env = envOf(tiled, floating);
          trail.push(`open ${opened}`);
          strip = S.stepped(strip, env, next() < 0.5 ? opened : undefined);
        } else if (roll < 0.3 && key !== undefined) {
          tiled = tiled.filter((each) => each !== key);
          floating = floating.filter((each) => each !== key);
          env = envOf(tiled, floating);
          trail.push(`close ${key}`);
          strip = S.stepped(strip, env, undefined);
        } else if (roll < 0.35 && key !== undefined) {
          trail.push(`report ${key}`);
          strip = S.stepped(strip, env, key);
        } else if (roll < 0.4 && key !== undefined) {
          // A window that wakes as a new one, as a page the last session opens again.
          const to = `w${++made}`;
          tiled = tiled.map((each) => (each === key ? to : each));
          floating = floating.map((each) => (each === key ? to : each));
          const listedFirst = next() < 0.5;
          trail.push(`rename ${key} to ${to}${listedFirst ? " after its listing" : ""}`);
          if (listedFirst) {
            strip = S.stepped(strip, envOf([...tiled, key], floating), undefined);
          }
          env = envOf(tiled, floating);
          strip = S.normalized(S.renamed(strip, env, key, to), env);
          strip = S.stepped(strip, env, undefined);
        } else {
          const actions: [string, () => S.Strip][] = [
            ["go", () => S.acted(strip, env, S.go, pick(directions))],
            ["move", () => S.acted(strip, env, S.move, pick(directions))],
            ["carry", () => S.acted(strip, env, S.carry, pick(directions))],
            ["join", () => S.acted(strip, env, S.join, pick(directions))],
            ["consume", () => S.acted(strip, env, S.consume)],
            ["expel", () => S.acted(strip, env, S.expel)],
            ["pull into stack", () => S.acted(strip, env, S.pullIntoStack)],
            ["unstack", () => S.acted(strip, env, S.unstack)],
            ["maximize", () => S.acted(strip, env, S.maximize)],
            ["cycle width", () => S.acted(strip, env, S.cycleWidth)],
            ["center", () => S.acted(strip, env, S.center)],
            ["park", () => S.acted(strip, env, S.park)],
            ["show", () => (key === undefined ? strip : S.acted(strip, env, S.show, key))],
            ["focus", () => (key === undefined ? strip : S.acted(strip, env, S.focus, key))],
            ["to workspace", () => S.acted(strip, env, S.moveToWorkspace, pick([1, 2, 3, "up", "down"] as const))],
            [
              "workspace",
              () => S.acted(strip, env, S.focusWorkspace, pick([1, 2, 3, "up", "down", "previous"] as const)),
            ],
            ["to screen", () => S.acted(strip, env, S.moveToScreen, pick(["main", "side"]))],
            ["screen", () => S.acted(strip, env, S.focusScreen, pick(["main", "side"]))],
            ["overview", () => S.acted(strip, env, S.toggleOverview)],
            ["fullscreen", () => S.acted(strip, env, S.toggleFullscreen)],
            ["move column", () => S.acted(strip, env, S.moveColumn, pick(["left", "right", "first", "last"] as const))],
            ["move tab", () => S.acted(strip, env, S.moveTab, pick(["previous", "next"] as const))],
            [
              "drop",
              () => (key === undefined ? strip : S.acted(strip, env, S.dropped, key, pick([1, 2, "park"] as const))),
            ],
          ];
          const [name, run] = pick(actions);
          trail.push(`${name}${key === undefined ? "" : ` (${key})`}`);
          strip = run();
        }
        const problems = problemsOf(strip, env);
        if (problems.length > 0) {
          throw new Error(`after ${trail.join(", ")}:\n${problems.join("\n")}`);
        }
      }
    });
  }
});
