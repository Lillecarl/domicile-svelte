import { describe, expect, test } from "bun:test";
import { Err, Ok, type Result } from "@cprussin/option-result";
import { type DbusBody, type DbusCall, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

import { SHELL_EVENTS, THEME_PATH } from "./feedback-theme";
import { applyStrengths, reloadFeedbackd } from "./feedbackd";

const PARENT = "/share/feedbackd/themes/default.json";
const SHIPPED = JSON.stringify({
  name: "default",
  profiles: [{ name: "quiet", feedbacks: [{ "event-name": "key-pressed", type: "VibraPattern", magnitudes: [0.2] }] }],
});
const AS_SHIPPED = { vibrateKeys: 100, vibrateCalls: 100, vibrateNotifications: 100, vibrateAlarms: 100 };
const missing: SystemError = { kind: SystemErrorKind.NotFound, message: "no such file" };

// A home of files and a session bus where feedbackd runs as pid 42, unless `running` is false.
const phone = (running = true) => {
  const files = new Map<string, string>([[PARENT, SHIPPED]]);
  const dirs = new Set<string>();
  const calls: DbusCall[] = [];
  const reply = (signature: string, body: unknown[]): Result<DbusBody, SystemError> =>
    Ok({ signature, body } as unknown as DbusBody);
  return {
    files,
    calls,
    desk: {
      files: {
        readText: async (path: string): Promise<Result<string, SystemError>> => {
          const text = files.get(path);
          return text === undefined ? Err(missing) : Ok(text);
        },
        write: async (path: string, data: Uint8Array | string): Promise<Result<"written", SystemError>> => {
          if (!dirs.has(path.slice(0, path.lastIndexOf("/")))) {
            return Err(missing);
          }
          files.set(path, String(data));
          return Ok("written" as const);
        },
        createDir: async (path: string): Promise<Result<"created", SystemError>> => {
          dirs.add(path);
          return Ok("created" as const);
        },
      },
      dbus: {
        call: async (call: DbusCall): Promise<Result<DbusBody, SystemError>> => {
          calls.push(call);
          switch (call.member) {
            case "GetConnectionUnixProcessID":
              return running ? reply("u", [42]) : Err({ kind: SystemErrorKind.Other, message: "no owner" });
            case "GetUnitByPID":
              return reply("o", ["/org/freedesktop/systemd1/unit/feedbackd"]);
            default:
              return reply("", []);
          }
        },
      },
    },
  };
};

describe("reloadFeedbackd", () => {
  test("has systemd send SIGHUP to feedbackd's unit", async () => {
    const { desk, calls } = phone();
    expect(await reloadFeedbackd(desk.dbus)).toBeUndefined();
    expect(calls.at(-1)).toMatchObject({
      path: "/org/freedesktop/systemd1/unit/feedbackd",
      interface: "org.freedesktop.systemd1.Unit",
      member: "Kill",
      body: ["main", 1],
    });
  });

  test("sends nothing while feedbackd is not running", async () => {
    const { desk, calls } = phone(false);
    expect(await reloadFeedbackd(desk.dbus)).toBeUndefined();
    expect(calls.map(({ member }) => member)).toEqual(["GetConnectionUnixProcessID"]);
  });
});

describe("applyStrengths", () => {
  test("writes the theme and reloads feedbackd", async () => {
    const { desk, files, calls } = phone();
    expect(await applyStrengths(desk, PARENT, { ...AS_SHIPPED, vibrateKeys: 50 })).toBeUndefined();
    expect(JSON.parse(files.get(THEME_PATH) ?? "")).toMatchObject({
      name: "domicile",
      "parent-name": "default",
      profiles: [{ name: "quiet", feedbacks: [{ "event-name": "key-pressed", magnitudes: [0.1] }, ...SHELL_EVENTS] }],
    });
    expect(calls.at(-1)?.member).toBe("Kill");
  });

  test("does nothing when the file already says so", async () => {
    const { desk, calls } = phone();
    await applyStrengths(desk, PARENT, AS_SHIPPED);
    const before = calls.length;
    expect(await applyStrengths(desk, PARENT, AS_SHIPPED)).toBeUndefined();
    expect(calls.length).toBe(before);
  });

  test("says so when the parent theme is not there", async () => {
    const { desk, files } = phone();
    expect(await applyStrengths(desk, "/nowhere.json", AS_SHIPPED)).toBe("no feedbackd theme at /nowhere.json");
    expect(files.has(THEME_PATH)).toBe(false);
  });
});
