import { expect, test } from "bun:test";

import { InOrder } from "./in-order";

test("steps run in order, and a failure stops only itself", async () => {
  const order = new InOrder();
  const ran: number[] = [];
  const first = order.run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    ran.push(1);
  });
  const second = order.run(async () => {
    ran.push(2);
    throw new Error("two");
  });
  const third = order.run(async () => {
    ran.push(3);
    return "three";
  });
  await first;
  expect(second).rejects.toThrow("two");
  expect(await third).toBe("three");
  expect(ran).toEqual([1, 2, 3]);
});
