import { describe, expect, test } from "bun:test";

import { Serial } from "./serial";

const failing = () => {
  const errors: unknown[] = [];
  return { errors, serial: new Serial((error) => errors.push(error)) };
};

describe("Serial", () => {
  test("a step runs at once when nothing waits", () => {
    const { serial } = failing();
    const ran: string[] = [];
    serial.run(() => ran.push("a"));
    expect(ran).toEqual(["a"]);
    expect(serial.busy).toBe(false);
  });

  test("a step pressed after a waiting one runs after it", async () => {
    const { serial } = failing();
    const ran: string[] = [];
    let release = () => {};
    const stills = new Promise<void>((resolve) => (release = resolve));
    const maximized = serial.after(
      () => stills,
      () => ran.push("maximize"),
    );
    serial.run(() => ran.push("focus right"));
    expect(ran).toEqual([]);
    expect(serial.busy).toBe(true);
    release();
    await maximized;
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ran).toEqual(["maximize", "focus right"]);
    expect(serial.busy).toBe(false);
  });

  test("a failed preparation is reported and its step still runs", async () => {
    const { serial, errors } = failing();
    const ran: string[] = [];
    void serial.after(
      () => Promise.reject(new Error("no still")),
      () => ran.push("unprepared"),
    );
    const next = serial.after(
      () => undefined,
      () => ran.push("next"),
    );
    await next;
    expect(ran).toEqual(["unprepared", "next"]);
    expect(errors).toHaveLength(1);
  });

  test("a step that throws at once is reported like one that waited", () => {
    const { serial, errors } = failing();
    const ran: string[] = [];
    serial.run(() => {
      throw new Error("bad step");
    });
    serial.run(() => ran.push("next"));
    expect(ran).toEqual(["next"]);
    expect(errors).toHaveLength(1);
  });

  test("after resolves once its own step ran", async () => {
    const { serial } = failing();
    const ran: string[] = [];
    await serial.after(
      () => Promise.resolve(),
      () => ran.push("dropped"),
    );
    expect(ran).toEqual(["dropped"]);
  });
});
