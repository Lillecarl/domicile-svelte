import { describe, expect, test } from "bun:test";
import { Ok } from "@cprussin/option-result";
import type { VirtualMonitor } from "@domicile-desktop/sdk/system";

import { parseSize, virtualMonitors } from "./virtual-monitors";

describe("parseSize", () => {
  test("WIDTHxHEIGHT, or 1920x1080", () => {
    expect(parseSize("1280x720")).toEqual({ width: 1280, height: 720 });
    expect(parseSize(undefined)).toEqual({ width: 1920, height: 1080 });
    for (const bad of ["0x720", "1280", "1280x", "axb", "1280x720x1"]) {
      expect(parseSize(bad)).toBeUndefined();
    }
  });
});

describe("virtualMonitors", () => {
  test("removes the newest first, and forgets one that ended", async () => {
    let ends: (() => void)[] = [];
    const removed: string[] = [];
    let made = 0;
    const monitors = virtualMonitors({
      addVirtual: (async () => {
        made += 1;
        const output = `VIRTUAL-${made}`;
        const ended = new Promise<never>((resolve) => ends.push(() => resolve(Ok("removed") as never)));
        const monitor = { output, ended, remove: () => removed.push(output), resize: () => undefined };
        return Ok(monitor as unknown as VirtualMonitor);
      }) as never,
    });
    expect((await monitors.add({ width: 1, height: 1 })).unwrapOr("")).toBe("VIRTUAL-1");
    expect((await monitors.add({ width: 1, height: 1 })).unwrapOr("")).toBe("VIRTUAL-2");
    ends[1]?.();
    ends = [];
    await Promise.resolve();
    expect(monitors.remove().unwrapOr("")).toBe("VIRTUAL-1");
    expect(removed).toEqual(["VIRTUAL-1"]);
    expect(monitors.remove().isErr()).toBe(true);
  });
});
