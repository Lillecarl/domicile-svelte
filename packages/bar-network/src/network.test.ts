import { expect, test } from "bun:test";

import { Err, Ok } from "@cprussin/option-result";
import { Connectivity, LinkKind } from "@domicile-desktop/system-network/network";

import { addressRowsOf, bandOf, needsPassphrase, shownOf, signalOf, speedOf, summaryOf } from "./network";

test("signals grade by thirds, speeds and bands read as people say them", () => {
  expect([signalOf(0.9), signalOf(0.5), signalOf(0.1)]).toEqual(["strong", "fair", "weak"]);
  expect([speedOf(867), speedOf(1000), speedOf(2500)]).toEqual(["867 Mb/s", "1 Gb/s", "2.5 Gb/s"]);
  expect([bandOf(2412), bandOf(5180), bandOf(5955)]).toEqual(["2.4 GHz", "5 GHz", "6 GHz"]);
});

test("the item shows the link, and says when the internet is out of reach", () => {
  const wifi = { kind: LinkKind.Wifi, ssid: "Home", strength: 0.8 } as const;
  expect(shownOf(Ok({ connectivity: Connectivity.Full, link: wifi }), false).label).toBe("Wi-Fi, strong signal: Home");
  const portal = shownOf(Ok({ connectivity: Connectivity.Portal, link: wifi }), true);
  expect(portal).toEqual({ link: wifi, label: "Wi-Fi, strong signal: Home; Wired, no internet", online: false });
});

test("a cable the service does not report shows as wired", () => {
  const none = { kind: LinkKind.None } as const;
  expect(shownOf(Ok({ connectivity: Connectivity.Full, link: none }), true).link.kind).toBe(LinkKind.Wired);
  expect(shownOf(undefined, false).label).toBe("Reading the network");
  expect(shownOf(Err({ kind: 0, message: "no bus" } as never), false)).toMatchObject({ online: false });
});

test("address rows leave out what is unknown", () => {
  const addresses = new Map([["wlp7s0", { ipv4: ["10.0.0.2/24"], ipv6: [], gateway: "10.0.0.1" }]]);
  expect(addressRowsOf(addresses, "wlp7s0")).toEqual([
    ["IPv4 address", ["10.0.0.2/24"]],
    ["Gateway", ["10.0.0.1"]],
  ]);
  expect(addressRowsOf(addresses, "enp8s0")).toEqual([]);
});

test("only a new secured network asks for a passphrase, and a connection reads at a glance", () => {
  const network = { path: "/a", ssid: "Cafe", strength: 0.5, secured: true, profile: undefined, connected: false };
  expect(needsPassphrase(network)).toBe(true);
  expect(needsPassphrase({ ...network, profile: "/saved" })).toBe(false);
  expect(needsPassphrase({ ...network, secured: false })).toBe(false);
  const connection = { ssid: "Home", strength: 0.9, frequency: 5180, bitrate: 866, ip: undefined };
  expect(summaryOf(connection)).toBe("Connected · strong signal · 5 GHz");
});
