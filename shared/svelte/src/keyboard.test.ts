import { describe, expect, test } from "bun:test";

import { Keyboard } from "./keyboard";

const setup = () => {
  const said: string[] = [];
  const at = { elsewhere: false };
  const keyboard = new Keyboard({
    toShell: () => said.push("shell"),
    toWindows: () => said.push("windows"),
    elsewhere: () => at.elsewhere,
  });
  const focus = (name: string) => () => said.push(name);
  return { said, keyboard, focus, at };
};
// A release moves the keys a microtask later.
const settled = () => Promise.resolve();

describe("Keyboard", () => {
  test("a claim brings the keys to the shell and focuses its surface", () => {
    const { said, keyboard, focus } = setup();
    keyboard.claim(focus("panel"));
    expect(said).toEqual(["shell", "panel"]);
    expect(keyboard.claimed).toBe(true);
  });

  test("the last claim ending gives the keys to the windows", async () => {
    const { said, keyboard, focus } = setup();
    const release = keyboard.claim(focus("panel"));
    said.length = 0;
    release();
    await settled();
    expect(said).toEqual(["windows"]);
    expect(keyboard.claimed).toBe(false);
  });

  test("a claim ending gives the keys back to the claim under it", async () => {
    const { said, keyboard, focus } = setup();
    keyboard.claim(focus("panel"));
    const menu = keyboard.claim(focus("menu"));
    said.length = 0;
    menu();
    await settled();
    expect(said).toEqual(["shell", "panel"]);
  });

  test("a claim under the last ending moves no keys", async () => {
    const { said, keyboard, focus } = setup();
    const panel = keyboard.claim(focus("panel"));
    keyboard.claim(focus("menu"));
    said.length = 0;
    panel();
    await settled();
    expect(said).toEqual([]);
    expect(keyboard.claimed).toBe(true);
  });

  test("keys a window took on its own stay there", async () => {
    const { said, keyboard, focus, at } = setup();
    keyboard.claim(focus("panel"));
    const menu = keyboard.claim(focus("menu"));
    at.elsewhere = true;
    said.length = 0;
    menu();
    await settled();
    expect(said).toEqual([]);
  });

  test("keys given inside a window make no claim", () => {
    const { said, keyboard, focus } = setup();
    keyboard.inWindow(focus("find"));
    expect(said).toEqual(["shell", "find"]);
    expect(keyboard.claimed).toBe(false);
  });

  test("a release told not to move the keys moves none", async () => {
    const { said, keyboard, focus } = setup();
    const release = keyboard.claim(focus("popup"));
    said.length = 0;
    release(false);
    await settled();
    expect(said).toEqual([]);
    expect(keyboard.claimed).toBe(false);
  });

  test("a claim made before the keys move back keeps them", async () => {
    const { said, keyboard, focus } = setup();
    const panel = keyboard.claim(focus("panel"));
    panel();
    keyboard.claim(focus("launcher"));
    said.length = 0;
    await settled();
    expect(said).toEqual([]);
  });

  test("a second release does nothing", async () => {
    const { said, keyboard, focus } = setup();
    const release = keyboard.claim(focus("panel"));
    release();
    await settled();
    said.length = 0;
    release();
    await settled();
    expect(said).toEqual([]);
  });

  test("the attachment focuses its element and releases on teardown", async () => {
    const { said, keyboard } = setup();
    const element = { focus: () => said.push("element") } as unknown as HTMLElement;
    const teardown = keyboard.take(element);
    expect(said).toEqual(["shell", "element"]);
    teardown();
    await settled();
    expect(said.at(-1)).toBe("windows");
  });

  test("a focusing attachment focuses its own way", () => {
    const { said, keyboard } = setup();
    const element = { select: () => said.push("selected") } as unknown as HTMLElement & { select: () => void };
    keyboard.focusing((each) => (each as typeof element).select())(element);
    expect(said).toEqual(["shell", "selected"]);
  });
});
