import { describe, expect, test } from "bun:test";

import { WindowManager, type WindowLayout } from "./manager";

const layoutLogging = (calls: string[]): WindowLayout =>
  new Proxy({} as WindowLayout, {
    get: (_, name: string) => {
      if (name === "listing") {
        return () => [{ key: "a", title: "A", app: "x", parked: false, private: false }];
      }
      if (name === "isOverview") {
        return () => true;
      }
      return (...args: unknown[]) => {
        calls.push(`${name}(${args.map((arg) => JSON.stringify(arg)).join(",")})`);
      };
    },
  });

describe("WindowManager", () => {
  test("an action with no layout mounted logs its name and does nothing", () => {
    const logged: string[] = [];
    const manager = new WindowManager((message) => logged.push(message));
    manager.close();
    manager.move("left");
    expect(logged).toEqual(["close: no layout is mounted", "move: no layout is mounted"]);
    expect(manager.mounted).toBe(false);
  });

  test("a question with no layout mounted answers as an empty desk", () => {
    const manager = new WindowManager(() => undefined);
    expect(manager.listing()).toEqual([]);
    expect(manager.recent()).toEqual([]);
    expect(manager.listWorkspaces()).toEqual([]);
    expect(manager.isOverview()).toBe(false);
    expect(manager.focusedScreen()).toBeUndefined();
    expect(manager.followOverview()).toBeUndefined();
  });

  test("calls go to the attached layout with their arguments", () => {
    const calls: string[] = [];
    const manager = new WindowManager();
    manager.attach(layoutLogging(calls));
    manager.move("up");
    manager.focusWorkspace(2, "DP-1");
    manager.openOwn("files");
    expect(calls).toEqual(['move("up")', 'focusWorkspace(2,"DP-1")', 'openOwn("files","","files")']);
    expect(manager.listing().map(({ key }) => key)).toEqual(["a"]);
    expect(manager.isOverview()).toBe(true);
    expect(manager.mounted).toBe(true);
  });

  test("detaching stops serving the layout", () => {
    const calls: string[] = [];
    const logged: string[] = [];
    const manager = new WindowManager((message) => logged.push(message));
    const detach = manager.attach(layoutLogging(calls));
    detach();
    manager.park();
    expect(calls).toEqual([]);
    expect(logged).toEqual(["park: no layout is mounted"]);
  });

  test("a stale detach leaves the newer layout attached", () => {
    const first: string[] = [];
    const second: string[] = [];
    const manager = new WindowManager();
    const detachFirst = manager.attach(layoutLogging(first));
    detachFirst();
    manager.attach(layoutLogging(second));
    detachFirst();
    manager.center();
    expect(second).toEqual(["center()"]);
  });

  test("a layout without the strip's part logs its actions as not supported, and answers as an empty desk", () => {
    const logged: string[] = [];
    const manager = new WindowManager((message) => logged.push(message));
    const shown: string[] = [];
    const single: WindowLayout = {
      openOwn: () => undefined,
      refocus: () => undefined,
      move: () => undefined,
      close: () => undefined,
      closeWindow: () => undefined,
      toggleFullscreen: () => undefined,
      unload: () => undefined,
      show: (key) => shown.push(key),
      shownWindow: () => "a",
      listing: () => [],
      recent: () => [],
      previewOf: () => undefined,
      goTo: () => false,
      saveSession: async () => undefined,
      inTurn: (step) => step(),
    };
    manager.attach(single);
    manager.consume();
    manager.focusWorkspace(2);
    manager.show("b");
    expect(logged).toEqual(["consume: not supported by this layout", "focusWorkspace: not supported by this layout"]);
    expect(shown).toEqual(["b"]);
    expect(manager.shownWindow()).toBe("a");
    expect(manager.listWorkspaces()).toEqual([]);
    expect(manager.isOverview()).toBe(false);
    expect(manager.followOverview(true)).toBeUndefined();
  });

  test("a second layout at once is a bug", () => {
    const manager = new WindowManager();
    manager.attach(layoutLogging([]));
    expect(() => manager.attach(layoutLogging([]))).toThrow("a second layout");
  });
});
