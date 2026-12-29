import { expect, test } from "bun:test";
import { flushSync, mount, unmount } from "svelte";

import Details from "./Details.svelte";

test("each row's label and values, and nothing without rows", () => {
  const target = document.createElement("div");
  const props = $state({ rows: [["Endpoint", ["192.0.2.2:51820"]]] as [string, string[]][] });
  const details = mount(Details, { target, props });
  expect(target.querySelector("dt")?.textContent).toBe("Endpoint");
  expect(target.querySelector("dd span")?.textContent).toBe("192.0.2.2:51820");
  props.rows = [];
  flushSync();
  expect(target.querySelector("details")).toBeNull();
  unmount(details);
});
