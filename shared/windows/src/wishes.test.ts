import { describe, expect, test } from "bun:test";

import { askedOf, NO_WANTS, type Wants } from "./wishes";

const maximized = (on: boolean): Wants => ({ ...NO_WANTS, maximized: on });

describe("askedOf", () => {
  test("a new wish the window is not yet is asked", () => {
    expect(askedOf(maximized(false), maximized(true), maximized(false))).toEqual({ maximized: true });
  });

  test("a wish the window already is, as the echo of a told state, asks nothing", () => {
    expect(askedOf(maximized(false), maximized(true), maximized(true))).toEqual({});
  });

  test("an unchanged wish asks nothing", () => {
    expect(askedOf(maximized(true), maximized(true), maximized(false))).toEqual({});
  });

  test("each state is asked on its own", () => {
    const now = { fullscreen: true, maximized: true, minimized: true };
    expect(askedOf(NO_WANTS, now, { ...NO_WANTS, maximized: true })).toEqual({ fullscreen: true, minimized: true });
  });
});

// The loop as the live desk ran it: the shell commits a maximize a step after
// it decides (`rearrange` waits for a still), tells the window its state each
// step, and the shim echoes each told state back as the window's wish.
const settles = (start: { is: boolean; wish: boolean }): boolean[] => {
  let is = start.is;
  let wish = start.wish;
  // A shell that just loaded has heard no wish yet.
  let heard = false;
  let pending: boolean[] = [];
  const history: boolean[] = [];
  for (let step = 0; step < 20; step += 1) {
    const told = is;
    const asked = askedOf(maximized(heard), maximized(wish), maximized(is)).maximized;
    heard = wish;
    const due = pending;
    pending = asked === undefined ? [] : [asked];
    for (const commit of due) {
      is = commit;
    }
    // The echo lands as next step's change of wish.
    wish = told;
    history.push(is);
  }
  return history;
};

test("a reload that disagrees with the engine settles instead of flipping forever", () => {
  const history = settles({ is: false, wish: true });
  expect(new Set(history.slice(-10)).size).toBe(1);
});
