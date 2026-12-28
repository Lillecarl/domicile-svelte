import { expect, test } from "bun:test";
import type { Domicile } from "@domicile-desktop/sdk/shell";
import { Retained, retainable } from "./retained.svelte";

const domicile = {} as Domicile; // make never reads it here.

const scoped = () => {
  const stopped: number[] = [];
  let next = 0;
  const scope = (run: () => void) => {
    const id = next++;
    run();
    return () => stopped.push(id);
  };
  return { scope, stopped };
};

test("every component that asks one shell gets the one value, made once", () => {
  let made = 0;
  const counter = retainable(() => ({ id: ++made }));
  const shell = new Retained(domicile, scoped().scope);
  expect(shell.get(counter)).toBe(shell.get(counter));
  expect(made).toBe(1);
});

test("each shell makes its own", () => {
  const box = retainable(() => ({}));
  const { scope } = scoped();
  expect(new Retained(domicile, scope).get(box)).not.toBe(new Retained(domicile, scope).get(box));
});

test("a value's effects end with the shell, not before", () => {
  const { scope, stopped } = scoped();
  const shell = new Retained(domicile, scope);
  shell.get(retainable(() => ({})));
  shell.get(retainable(() => ({})));
  expect(stopped).toEqual([]);
  shell.dispose();
  expect(stopped).toEqual([0, 1]);
});
