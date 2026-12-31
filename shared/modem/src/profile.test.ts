import { Err, Ok } from "@cprussin/option-result";
import { type DbusCall, ListenedKind, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { describe, expect, test } from "bun:test";

import {
  apnRefused,
  type Choices,
  chosenFor,
  dataProfileOf,
  type DataSettings,
  differs,
  handedBack,
  keepDataSettings,
  type NmSettings,
  profileInUse,
  readChoices,
  settingsWith,
  settledWith,
  wantedOf,
  written,
} from "./profile";

const s = (value: string) => ({ signature: "s", value });
const b = (value: boolean) => ({ signature: "b", value });
const settings = (gsm: Record<string, unknown>, used = 0): NmSettings => ({
  connection: { id: s("tre"), type: s("gsm"), uuid: s("u"), timestamp: { signature: "t", value: used } },
  gsm,
  ipv4: { method: s("auto"), addresses: { signature: "aau", value: [] } },
});
const profileOf = (gsm: Record<string, unknown>, used = 0, path = "/s/1") => {
  const profile = dataProfileOf(path, settings(gsm, used));
  if (profile === undefined) {
    throw new Error("no profile");
  }
  return profile;
};
const roams = profileOf({ apn: s("own.example") });
const stays = profileOf({ apn: s("own.example"), "home-only": b(true) });

test("a profile roams unless it is for home only, and one for Wi-Fi is none", () => {
  expect(roams.values).toEqual({ roaming: true, apn: "own.example" });
  expect(stays.values).toEqual({ roaming: false, apn: "own.example" });
  expect(profileOf({}).values).toEqual({ roaming: true, apn: "" });
  expect(dataProfileOf("/s/2", { connection: { type: s("802-11-wireless"), uuid: s("w") } })).toBeUndefined();
  expect(dataProfileOf("/s/2", undefined)).toBeUndefined();
});

test("the profile is the one in use, else the last used that the modem can use", () => {
  const [old, late, other] = [profileOf({}, 1, "/s/1"), profileOf({}, 2, "/s/2"), profileOf({}, 3, "/s/3")];
  expect(profileInUse([old, late, other], ["/s/1"], [])).toBe(old);
  expect(profileInUse([old, late, other], [], ["/s/1", "/s/2"])).toBe(late);
  expect(profileInUse([old, late, other], [], [])).toBe(other);
  expect(profileInUse([], [], [])).toBeUndefined();
});

describe("settingsWith", () => {
  test("changes the asked value alone, and passes the rest on with its types", () => {
    const next = settingsWith(roams, { roaming: false, apn: "own.example" });
    expect(next).toEqual({ ...roams.settings, gsm: { apn: s("own.example"), "home-only": b(true) } });
  });

  test("an access point turns the search for one off, and none turns it on", () => {
    expect(settingsWith(roams, { roaming: true, apn: "x" }).gsm).toEqual({ apn: s("x"), "auto-config": b(false) });
    expect(settingsWith(roams, { roaming: true, apn: "" }).gsm).toEqual({ "auto-config": b(true) });
  });
});

test("an access point is what NetworkManager takes", () => {
  expect(apnRefused("")).toBeUndefined();
  expect(apnRefused("DATA.TRE_1-x.se")).toBeUndefined();
  expect(apnRefused("a b")).toBeDefined();
  expect(apnRefused("a".repeat(64))).toBeUndefined();
  expect(apnRefused("a".repeat(65))).toBeDefined();
});

describe("a choice", () => {
  const off = chosenFor({}, roams, "roaming", false);

  test("is wanted until the profile has it, and stays known after", () => {
    expect(wantedOf(off, roams)).toEqual({ roaming: false, apn: "own.example" });
    expect(settledWith(off, roams)).toEqual(off);
    expect(wantedOf(off, stays)).toBeUndefined();
    expect(differs(settledWith(off, stays).u?.roaming)).toBe(true);
  });

  test("is wanted again after a boot wrote the profile's own value back", () => {
    const kept = settledWith(written(off, roams, { roaming: false, apn: "own.example" }), stays);
    expect(wantedOf(settledWith(kept, roams), roams)?.roaming).toBe(false);
  });

  test("changes twice before the profile is read, and the own value stays the first", () => {
    const [x, y] = [profileOf({ apn: s("x") }), "y"];
    const first = written(chosenFor({}, roams, "apn", "x"), roams, { roaming: true, apn: "x" });
    const second = settledWith(chosenFor(first, x, "apn", y), x);
    expect(second.u?.apn).toMatchObject({ set: y, own: "own.example" });
  });

  test("outlives a new value of the profile's own, which Reset then hands back", () => {
    const x = written(chosenFor({}, roams, "apn", "x"), roams, { roaming: true, apn: "x" });
    const rebuilt = profileOf({ apn: s("new.example") });
    const kept = settledWith(x, rebuilt);
    expect(wantedOf(kept, rebuilt)?.apn).toBe("x");
    expect(wantedOf(handedBack(kept, profileOf({ apn: s("x") }), "apn"), profileOf({ apn: s("x") }))?.apn).toBe(
      "new.example",
    );
  });

  test("goes once the profile has its own value back", () => {
    const back = handedBack(settledWith(off, stays), stays, "roaming");
    expect(differs(back.u?.roaming)).toBe(false);
    expect(settledWith(back, stays)).toEqual(back);
    expect(settledWith(back, roams)).toEqual({});
  });
});

test("choices are read back, and anything else is none", () => {
  const choices: Choices = { u: { roaming: { set: false, own: true }, apn: { set: "x", own: "", put: "x" } } };
  expect(readChoices(JSON.stringify(choices))).toEqual(choices);
  expect(readChoices(JSON.stringify({ u: { roaming: { set: "no", own: true }, apn: 3 } }))).toEqual({ u: {} });
  for (const text of [null, "", "{", "null", "3"]) {
    expect(readChoices(text)).toEqual({});
  }
});

/** NMActiveConnectionState: activating, activated and deactivating. */
const [STARTING, UP, GOING] = [1, 2, 3];

/** NetworkManager with one modem and a profile for it; `asked` holds each write and activation. */
const manager = (state: number | undefined) => {
  const asked: string[] = [];
  let gsm: Record<string, unknown> = { apn: s("own.example") };
  let refuses = false;
  let told: (() => void) | undefined;
  const answer = (...body: unknown[]) => Ok({ signature: "", body });
  const bus = {
    call: async ({ path, member, body }: DbusCall) => {
      switch (member) {
        case "GetDevices":
          return answer(["/d/2"]);
        case "ListConnections":
          return answer(["/s/1"]);
        case "GetSettings":
          return answer(settings(gsm));
        case "Get":
          return answer(
            path === "/d/2"
              ? { signature: "u", value: 8 }
              : { signature: "ao", value: state === undefined ? [] : ["/a/1"] },
          );
        case "GetAll":
          return answer(
            path === "/a/1"
              ? { Connection: { signature: "o", value: "/s/1" }, State: { signature: "u", value: state } }
              : // The device names none while one goes and the next has not begun.
                { ActiveConnection: { signature: "o", value: "/" } },
          );
        case "Update2":
          asked.push("write");
          if (refuses) {
            return Err({ kind: SystemErrorKind.Other, message: "Not authorized" });
          }
          gsm = (body?.[0] as NmSettings).gsm ?? {};
          told?.();
          return answer({});
        default:
          asked.push(`${member} ${JSON.stringify(body)}`);
          return answer("/a/2");
      }
    },
    match: async () =>
      Ok({
        stop: () => undefined,
        items: new ReadableStream({
          start: (controller) => {
            told = () => controller.enqueue({ kind: ListenedKind.Heard });
          },
        }),
      }),
  };
  return {
    bus: bus as never,
    asked,
    gsm: () => gsm,
    refuse: (on: boolean) => {
      refuses = on;
    },
    /** Writes the profile's own value again, as a boot does. */
    declare: () => {
      gsm = { apn: s("own.example") };
      told?.();
    },
  };
};

const kept = (state: number | undefined, choices: Choices = {}) => {
  const nm = manager(state);
  let held = choices;
  let now: DataSettings | undefined;
  const keeper = keepDataSettings(
    nm.bus,
    {
      read: () => held,
      write: (next) => {
        held = next;
      },
    },
    (settings) => {
      now = settings;
    },
    5,
  );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return { ...nm, keeper, settle, held: () => held, now: () => now };
};

describe("keepDataSettings", () => {
  test.each([STARTING, UP])("writes a choice once, and makes a connection in state %d again", async (state) => {
    const { keeper, settle, asked, gsm, now } = kept(state);
    await settle();
    expect(now()?.profile?.values).toEqual({ roaming: true, apn: "own.example" });
    expect(asked).toEqual([]);
    keeper.choose("roaming", false);
    await settle();
    expect(asked).toEqual(["write", 'ActivateConnection ["/s/1","/d/2","/"]']);
    expect(gsm()["home-only"]).toEqual(b(true));
    expect(now()?.profile?.values.roaming).toBe(false);
    keeper.stop();
  });

  test.each([undefined, GOING])("leaves data off that is off, or going: %p", async (state) => {
    const { keeper, settle, asked } = kept(state);
    await settle();
    keeper.choose("apn", "x");
    await settle();
    expect(asked).toEqual(["write"]);
    keeper.stop();
  });

  test("puts a kept choice back at the start, and each time the profile is declared again", async () => {
    const { keeper, settle, asked, gsm, declare } = kept(undefined, { u: { roaming: { set: false, own: true } } });
    await settle();
    expect(gsm()["home-only"]).toEqual(b(true));
    declare();
    await settle();
    expect(gsm()["home-only"]).toEqual(b(true));
    expect(asked).toEqual(["write", "write"]);
    keeper.stop();
  });

  test("hands the profile's own value back, and keeps nothing of it", async () => {
    const { keeper, settle, gsm, held } = kept(undefined);
    await settle();
    keeper.choose("apn", "x");
    await settle();
    expect(gsm()["apn"]).toEqual(s("x"));
    keeper.handBack("apn");
    await settle();
    expect(gsm()["apn"]).toEqual(s("own.example"));
    expect(held()).toEqual({});
    keeper.stop();
  });

  test("tells a refusal, does not ask again by itself, and does when it is chosen again", async () => {
    const { keeper, settle, asked, now, refuse } = kept(undefined);
    await settle();
    refuse(true);
    keeper.choose("roaming", false);
    await settle();
    expect(now()?.refused?.message).toBe("Not authorized");
    expect(now()?.profile?.values.roaming).toBe(true);
    expect(asked).toEqual(["write"]);
    refuse(false);
    keeper.choose("roaming", false);
    await settle();
    expect(now()?.refused).toBeUndefined();
    expect(now()?.profile?.values.roaming).toBe(false);
    keeper.stop();
  });
});
