import { describe, expect, test } from "bun:test";

import { Err, None, Ok, type Option, type Result, Some } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { Connectivity, LinkKind, type Network } from "@domicile-desktop/system-network/network";

import { followPortals } from "./portal";

const wifi = (ssid: string) =>
  Ok<Network, SystemError>({ connectivity: Connectivity.Portal, link: { kind: LinkKind.Wifi, ssid, strength: 0.5 } });
const offline = Ok<Network, SystemError>({ connectivity: Connectivity.None, link: { kind: LinkKind.None } });
const unanswered = Err<Option<string>, SystemError>({ kind: 0, message: "no answer" } as never);

/** A desk whose checks answer from `answers`, in order, and whose waits run when told. */
const desk = (answers: Result<Option<string>, SystemError>[], recheck?: () => number) => {
  let on: ((network: Result<Network, SystemError>) => void) | undefined;
  const shown: (string | undefined)[] = [];
  const networks: (string | undefined)[] = [];
  const waits: number[] = [];
  let pending: (() => void) | undefined;
  let checks = 0;
  const watched = followPortals({
    watch: (listener) => {
      on = listener;
      return () => (on = undefined);
    },
    check: () => {
      checks += 1;
      return Promise.resolve(answers.shift() ?? Ok(None()));
    },
    show: (url, network) => {
      shown.push(url);
      networks.push(network);
    },
    ...(recheck === undefined ? {} : { recheck }),
    report: () => undefined,
    wait: (ms, then) => {
      waits.push(ms);
      pending = then;
      return () => (pending = undefined);
    },
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return {
    watched,
    shown,
    networks,
    waits,
    checks: () => checks,
    join: async (network: Result<Network, SystemError>) => {
      on?.(network);
      await settle();
    },
    tick: async () => {
      const then = pending;
      pending = undefined;
      then?.();
      await settle();
    },
  };
};

describe("followPortals", () => {
  test("shows the sign-in page on joining, and hides it once let through", async () => {
    const it = desk([Ok(Some("http://portal/login")), Ok(Some("http://portal/login")), Ok(None())]);
    await it.join(wifi("Cafe"));
    expect(it.shown).toEqual(["http://portal/login"]);
    await it.tick();
    expect(it.shown).toEqual(["http://portal/login"]);
    await it.tick();
    expect(it.shown).toEqual(["http://portal/login", undefined]);
    expect(it.waits).toEqual([3000, 3000]);
  });

  test("names the network whose page it shows", async () => {
    const it = desk([Ok(Some("http://portal/login"))]);
    await it.join(wifi("Cafe"));
    expect(it.networks).toEqual(["Cafe"]);
  });

  test("waits as long as it is told between checks, and checks now when asked", async () => {
    let ms = 60_000;
    const portal = Ok<Option<string>, SystemError>(Some("http://portal/login"));
    const it = desk([portal, portal, Ok(None())], () => ms);
    await it.join(wifi("Cafe"));
    ms = 3000;
    it.watched.again();
    await it.join(wifi("Cafe"));
    expect(it.checks()).toBe(2);
    expect(it.waits).toEqual([60_000, 3000]);
    await it.tick();
    expect(it.shown).toEqual(["http://portal/login", undefined]);
    it.watched.again();
    expect(it.checks()).toBe(3);
  });

  test("checks a network once, not again for a change of signal", async () => {
    const it = desk([]);
    await it.join(wifi("Home"));
    await it.join(wifi("Home"));
    expect(it.checks()).toBe(1);
    await it.join(wifi("Cafe"));
    expect(it.checks()).toBe(2);
  });

  test("hides the page and stops checking when the desk leaves", async () => {
    const it = desk([Ok(Some("http://portal"))]);
    await it.join(wifi("Cafe"));
    await it.join(offline);
    expect(it.shown).toEqual(["http://portal", undefined]);
    await it.tick();
    expect(it.checks()).toBe(1);
  });

  test("waits longer after each check that gets no answer", async () => {
    const it = desk([unanswered, unanswered, unanswered, Ok(None())]);
    await it.join(wifi("Cafe"));
    await it.tick();
    await it.tick();
    await it.tick();
    expect(it.waits).toEqual([3000, 6000, 12000]);
    expect(it.checks()).toBe(4);
  });

  test("dismissed, it checks again only on another network", async () => {
    const it = desk([Ok(Some("http://portal")), Ok(Some("http://portal"))]);
    await it.join(wifi("Cafe"));
    it.watched.dismiss();
    await it.tick();
    expect(it.checks()).toBe(1);
    await it.join(wifi("Hotel"));
    expect(it.checks()).toBe(2);
    expect(it.shown).toEqual(["http://portal", "http://portal"]);
  });
});
