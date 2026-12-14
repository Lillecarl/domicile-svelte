import { describe, expect, test } from "bun:test";
import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { Capturing } from "@domicile-desktop/sdk/portal";

import { ago, isAgent, pillLabel, reach, sessionsName, usesOf } from "./agents";

const agent = (id: number, name = "Claude Code", windows?: string[]) =>
  Capturing.Agent(
    { id, appId: "" },
    {
      agent: name,
      reach:
        windows === undefined
          ? { kind: "desk" }
          : {
              kind: "windows",
              windows: windows.map((title, at) => ({ id: String(at), browser: false, title, app: undefined })),
            },
      actions: [],
    },
  );

const seat = (id: string, holds: string[], focused?: string, taken: string[] = []): Seat => ({
  id,
  name: "Claude Code",
  pointer: undefined,
  focused,
  holds,
  taken,
  asking: undefined,
});

describe("reach", () => {
  test("names the whole desktop, or each window", () => {
    expect(reach(agent(1))).toBe("your whole desktop");
    expect(reach(agent(1, "Claude Code", ["Inbox", ""]))).toBe("Inbox and an untitled window");
  });
});

describe("usesOf", () => {
  const title = (appId: string) => `title of ${appId}`;

  test("the window its keyboard is in is typed in, the others pointed at, then the taken ones", () => {
    const seats = [seat("agent-7", ["kitty", "firefox", "mail"], "kitty", ["mail"])];
    expect(usesOf(agent(7), seats, title)).toEqual([
      { appId: "kitty", how: "typing", title: "title of kitty" },
      { appId: "firefox", how: "pointing", title: "title of firefox" },
      { appId: "mail", how: "taken", title: "title of mail" },
    ]);
  });

  test("another session's seat, or none yet, uses nothing", () => {
    expect(usesOf(agent(7), [seat("agent-8", ["kitty"])], title)).toEqual([]);
    expect(usesOf(agent(7), undefined, title)).toEqual([]);
  });
});

describe("naming sessions", () => {
  test("one agent's sessions go by its name, several agents as Agents", () => {
    expect(pillLabel([agent(1), agent(2)])).toBe("Claude Code");
    expect(pillLabel([agent(1), agent(2, "Codex")])).toBe("Agents");
    expect(sessionsName([agent(1)])).toBeUndefined();
    expect(sessionsName([agent(1), agent(2)])).toBe("2 Claude Code sessions");
    expect(sessionsName([agent(1), agent(2, "Codex"), agent(3)])).toBe("3 agents");
  });
});

test("ago counts minutes, then hours", () => {
  expect(ago(0, 59_000)).toBe("just now");
  expect(ago(0, 125_000)).toBe("2 min ago");
  expect(ago(0, 3 * 3_600_000 + 1)).toBe("3 hr ago");
});

test("isAgent picks agents out of every capture", () => {
  const cast = Capturing.ScreenCast({ id: 2, appId: "obs" }, { sources: [] });
  expect([agent(1), cast].filter(isAgent).map(({ id }) => id)).toEqual([1]);
});
