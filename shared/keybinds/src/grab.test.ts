import { expect, test } from "bun:test";

import { grabChords } from "./grab";

const fakeKeyboard = (untypable: readonly string[] = []) => {
  const grabbed = new Map<string, boolean>();
  let listener: ((shortcut: { chord: string }) => void) | undefined;
  const keyboard = {
    grab: (chord: string, { whileInhibited }: { whileInhibited: boolean }) => {
      if (untypable.includes(chord)) throw new Error(`no key for ${chord}`);
      grabbed.set(chord, whileInhibited);
    },
    ungrab: (chord: string) => grabbed.delete(chord),
    on: (_event: "shortcut", heard: (shortcut: { chord: string }) => void) => {
      listener = heard;
      return () => (listener = undefined);
    },
  };
  return { keyboard: keyboard as never, grabbed, press: (chord: string) => listener?.({ chord }) };
};

const fakePage = () => {
  const handlers = new Set<(event: Event) => void>();
  return {
    page: {
      addEventListener: (_type: string, handler: (event: Event) => void) => handlers.add(handler),
      removeEventListener: (_type: string, handler: (event: Event) => void) => handlers.delete(handler),
    } as never,
    handlers,
    keydown: (init: Partial<KeyboardEvent>) => {
      let stopped = false;
      const event = {
        key: "",
        code: "",
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        ...init,
        preventDefault: () => undefined,
        stopImmediatePropagation: () => (stopped = true),
      } as unknown as Event;
      for (const handler of handlers) handler(event);
      return stopped;
    },
  };
};

test("each press of a grabbed chord runs once, and only its own chords", () => {
  const { keyboard, press } = fakeKeyboard();
  const { page } = fakePage();
  const heard: string[] = [];
  grabChords(keyboard, [{ chord: "Meta+Tab" }], (chord) => heard.push(chord), page);
  press("Meta+Tab");
  press("Meta+q");
  expect(heard).toEqual(["Meta+Tab"]);
});

test("the page's keydown of a grabbed chord is swallowed, others pass", () => {
  const { keyboard } = fakeKeyboard();
  const { page, keydown } = fakePage();
  grabChords(keyboard, [{ chord: "Meta+Tab" }], () => undefined, page);
  expect(keydown({ key: "Tab", code: "Tab", metaKey: true })).toBe(true);
  expect(keydown({ key: "a", code: "KeyA" })).toBe(false);
});

test("an untypable chord is skipped, the rest bind, and stop gives every grab back", () => {
  const { keyboard, grabbed } = fakeKeyboard(["Meta+NoSuchKey"]);
  const { page, handlers } = fakePage();
  const stop = grabChords(
    keyboard,
    [{ chord: "Meta+NoSuchKey" }, { chord: "XF86PowerOff", whileInhibited: true }],
    () => undefined,
    page,
  );
  expect([...grabbed]).toEqual([["XF86PowerOff", true]]);
  stop();
  expect(grabbed.size).toBe(0);
  expect(handlers.size).toBe(0);
});
