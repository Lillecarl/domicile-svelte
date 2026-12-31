import { Err, Ok, type Result } from "@cprussin/option-result";
import { type DbusCall, Listened, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { type Wifi, WifiBackend, type WifiDesktop } from "@domicile-desktop/system-network/wifi";
import { sleep } from "@domicile-svelte/svelte";
import { expect, test } from "bun:test";

import { JoinErrorKind, joinWifi } from "./wifi-join";

const home = { path: "/ap", ssid: "Home", strength: 1, secured: true, profile: undefined, connected: false };
const saved = { profile: "/saved", ssid: "Home" };
const wifi = { backend: WifiBackend.NetworkManager, device: "/dev", saved: [saved] } as unknown as Wifi;

/** NetworkManager's end of the bus: the calls it got, and the states its device tells. */
const bus = (refuses = false) => {
  const calls: string[] = [];
  let stopped = 0;
  let tell: ((state: number, reason?: number) => void) | undefined;
  let end = () => undefined as void;
  const desktop = {
    dbus: {
      call: async ({ member }: DbusCall): Promise<Result<NonNullable<unknown>, SystemError>> => {
        calls.push(member);
        return refuses ? Err({ kind: SystemErrorKind.Dbus, message: "refused" }) : Ok({ signature: "", body: [] });
      },
      match: async () => {
        const items = new ReadableStream({
          start: (controller) => {
            tell = (state, reason = 0) =>
              controller.enqueue(Listened.Heard({ member: "StateChanged", body: [state, 0, reason] }));
            end = () => controller.close();
          },
        });
        return Ok({ items, stop: () => void (stopped += 1), ended: new Promise(() => undefined) });
      },
    },
  } as unknown as WifiDesktop;
  return {
    calls,
    desktop,
    end: () => end(),
    get stopped() {
      return stopped;
    },
    states: async (...states: (number | [number, number])[]) => {
      await sleep(1);
      states.forEach((each) => (Array.isArray(each) ? tell?.(...each) : tell?.(each)));
    },
  };
};

const outcome = (result: Result<"joined", { kind: JoinErrorKind }>) =>
  result.match<string>({ Ok: () => "joined", Err: ({ kind }) => JoinErrorKind[kind] });

test("a join ends when the device is on the network, not when the call is answered", async () => {
  const { desktop, states, calls } = bus();
  let ended = false;
  const joining = joinWifi(desktop, wifi, home, "hunterhunter").finally(() => (ended = true));
  await states(110, 30, 40, 60);
  await sleep(1);
  expect(ended).toBe(false);
  await states(100);
  expect(outcome(await joining)).toBe("joined");
  expect(calls).toEqual(["AddAndActivateConnection"]);
});

test("a wrong password is told apart from every other failure", async () => {
  const wrong = bus();
  const first = joinWifi(wrong.desktop, wifi, home, "wrong");
  await wrong.states(40, 60, [120, 7]);
  expect(outcome(await first)).toBe("Password");
  expect(wrong.stopped).toBe(1);

  const gone = bus();
  const second = joinWifi(gone.desktop, wifi, home, "hunterhunter");
  await gone.states(40, 50, [120, 53]);
  expect(outcome(await second)).toBe("Other");
});

test("a join that is broken off, or whose service goes, ends too", async () => {
  const left = bus();
  const first = joinWifi(left.desktop, wifi, home, "hunterhunter");
  await left.states(40, 30);
  expect(outcome(await first)).toBe("Other");

  const dead = bus();
  const second = joinWifi(dead.desktop, wifi, home, "hunterhunter");
  await sleep(1);
  dead.end();
  expect(outcome(await second)).toBe("Other");
});

test("a refused call ends the join and the listening", async () => {
  const refusing = bus(true);
  expect(outcome(await joinWifi(refusing.desktop, wifi, home, "hunterhunter"))).toBe("Other");
  expect(refusing.stopped).toBe(1);
});

test("a new password replaces the saved one, and a saved network joins without one", async () => {
  const known = { ...home, profile: "/saved" };
  const again = bus();
  const first = joinWifi(again.desktop, wifi, known, "hunterhunter");
  await again.states(40, 100);
  await first;
  expect(again.calls).toEqual(["Delete", "AddAndActivateConnection"]);

  const plain = bus();
  const second = joinWifi(plain.desktop, wifi, known, undefined);
  await plain.states(40, 100);
  await second;
  expect(plain.calls).toEqual(["ActivateConnection"]);
});
