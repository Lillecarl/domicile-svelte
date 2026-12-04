import { expect, test } from "bun:test";

import { around, type Tree } from "./inert";

interface Node extends Tree {
  name: string;
  parentElement: Node | null;
  children: Node[];
}

const node = (name: string, children: Node[] = []): Node => {
  const made: Node = { name, parentElement: null, children };
  for (const child of children) {
    child.parentElement = made;
  }
  return made;
};

// body > [bar, desktop > [windows, lock > [field]], blank]
const field = node("field");
const lock = node("lock", [field]);
const desktop = node("desktop", [node("windows"), lock]);
node("body", [node("bar"), desktop, node("blank")]);

test("everything beside the lock and its ancestors is held apart", () => {
  expect(around(lock).map(({ name }) => name)).toEqual(["windows", "bar", "blank"]);
});

test("nothing inside the lock is held apart", () => {
  expect(around(lock).some(({ name }) => name === "field")).toBe(false);
});

test("an element with no parent holds nothing apart", () => {
  expect(around(node("alone"))).toEqual([]);
});
