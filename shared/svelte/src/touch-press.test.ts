import { afterEach, beforeEach, expect, test } from "bun:test";

import { touchPresses } from "./touch-press";

type Fields = { pointerId?: number; clientX?: number; clientY?: number; pointerType?: string };

let clicks: string[];
let stop: () => void;
let one: HTMLButtonElement;
let two: HTMLButtonElement;

const fire = (target: EventTarget, type: string, fields: Fields = {}) => {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerType: "touch",
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    ...fields,
  });
  target.dispatchEvent(event);
  return event;
};

/** What the engine sends for a finger held long enough for a menu. */
const menu = (target: EventTarget) =>
  target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));

beforeEach(() => {
  clicks = [];
  document.body.replaceChildren();
  [one, two] = ["one", "two"].map((name) => {
    const button = document.createElement("button");
    button.append(document.createElement("span"));
    button.addEventListener("click", () => clicks.push(name));
    document.body.append(button);
    return button;
  }) as [HTMLButtonElement, HTMLButtonElement];
  // happy-dom lays nothing out: the finger is over the first button above x 100.
  Object.assign(document, { elementFromPoint: (x: number) => (x < 100 ? one : two) });
  stop = touchPresses(document);
});

afterEach(() => stop());

test("a tap is the engine's own click, not one more", () => {
  fire(one, "pointerdown");
  fire(one, "pointerup");
  expect(clicks).toEqual([]);
});

test("a held button is pressed when the finger lifts", () => {
  fire(one.firstElementChild!, "pointerdown");
  menu(one.firstElementChild!);
  expect(clicks).toEqual([]);
  fire(one, "pointerup");
  expect(clicks).toEqual(["one"]);
});

test("two fingers press both of their buttons, in the order they lift", () => {
  fire(one, "pointerdown");
  fire(two, "pointerdown", { pointerId: 2, clientX: 110 });
  fire(two, "pointerup", { pointerId: 2, clientX: 110 });
  fire(one, "pointerup");
  expect(clicks).toEqual(["two", "one"]);
});

test("a click the engine sends as well counts once", () => {
  fire(one, "pointerdown");
  menu(one);
  fire(one, "pointerup");
  fire(one, "click");
  expect(clicks).toEqual(["one"]);
  fire(one, "pointerdown");
  fire(one, "pointerup");
  fire(one, "click");
  expect(clicks).toEqual(["one", "one"]);
});

test("a hold that a control uses for itself is no press", () => {
  one.addEventListener("contextmenu", (event) => event.preventDefault());
  fire(one, "pointerdown");
  menu(one);
  fire(one, "pointerup");
  expect(clicks).toEqual([]);
});

test("a finger that moved, left the button or was taken away presses nothing", () => {
  fire(one, "pointerdown");
  menu(one);
  fire(one, "pointermove", { clientY: 40 });
  fire(one, "pointerup");
  fire(one, "pointerdown");
  menu(one);
  fire(one, "pointerup", { clientX: 110 });
  fire(one, "pointerdown");
  menu(one);
  fire(one, "pointercancel");
  fire(one, "pointerup");
  expect(clicks).toEqual([]);
});

test("a disabled button, one that is gone and a mouse press nothing", () => {
  one.disabled = true;
  fire(one, "pointerdown");
  menu(one);
  fire(one, "pointerup");
  one.disabled = false;
  fire(one, "pointerdown");
  menu(one);
  one.remove();
  fire(document, "pointerup");
  fire(two, "pointerdown", { pointerType: "mouse", clientX: 110 });
  menu(two);
  fire(two, "pointerup", { pointerType: "mouse", clientX: 110 });
  expect(clicks).toEqual([]);
});
