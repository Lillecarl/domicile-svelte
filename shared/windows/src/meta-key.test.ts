import { describe, expect, test } from "bun:test";
import type { Modifiers } from "@domicile-desktop/sdk/desktop/keyboard";
import { followMeta } from "./meta-key.svelte";

const NONE: Modifiers = { alt: false, ctrl: false, shift: false, meta: false };

const keyEvent = (type: string, metaKey: boolean) => Object.assign(new Event(type), { metaKey });

const sources = () => {
  const listeners = new Set<() => void>();
  const keyboard = {
    modifiers: NONE as Modifiers | undefined,
    on: (_type: "modifierschange", listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const seat = (modifiers: Modifiers) => {
    keyboard.modifiers = modifiers;
    for (const listener of listeners) listener();
  };
  return { document: new EventTarget(), window: new EventTarget(), keyboard, seat, listeners };
};

describe("followMeta", () => {
  test("Meta held for a native window reaches the shell through the seat's modifiers", () => {
    const where = sources();
    let held = false;
    followMeta(where, (now) => (held = now));

    where.seat({ ...NONE, meta: true });
    expect(held).toBe(true);
    where.seat(NONE);
    expect(held).toBe(false);
  });

  test("a key the page hears still says whether Meta is held", () => {
    const where = sources();
    let held = false;
    followMeta(where, (now) => (held = now));

    where.document.dispatchEvent(keyEvent("keydown", true));
    expect(held).toBe(true);
    where.document.dispatchEvent(keyEvent("keyup", false));
    expect(held).toBe(false);
  });

  test("the page losing focus lets Meta go", () => {
    const where = sources();
    let held = false;
    followMeta(where, (now) => (held = now));

    where.seat({ ...NONE, meta: true });
    where.window.dispatchEvent(new Event("blur"));
    expect(held).toBe(false);
  });

  test("stopping listens to nothing more", () => {
    const where = sources();
    let held = false;
    const stop = followMeta(where, (now) => (held = now));

    stop();
    where.seat({ ...NONE, meta: true });
    where.document.dispatchEvent(keyEvent("keydown", true));
    expect(held).toBe(false);
    expect(where.listeners.size).toBe(0);
  });
});
