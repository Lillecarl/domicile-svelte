/**
 * The network item's and panel's words, ported from manganese's. Pure
 * functions over what NetworkManager, iwd and `ip` report.
 */
import type { Result } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import type { Addressing } from "@domicile-desktop/system-network/interfaces";
import { Connectivity, type Link, LinkKind, type Network } from "@domicile-desktop/system-network/network";
import type { WifiConnection, WifiNetwork } from "@domicile-desktop/system-network/wifi";

/** A Wi-Fi signal's grade, by thirds of 0 through 1. */
export const signalOf = (strength: number): "strong" | "fair" | "weak" => {
  if (strength >= 2 / 3) {
    return "strong";
  }
  return strength >= 1 / 3 ? "fair" : "weak";
};

/** A link's speed in Mb/s as people read it: `867 Mb/s`, `1 Gb/s`. */
export const speedOf = (mbps: number): string =>
  mbps >= 1000 ? `${Math.round(mbps / 100) / 10} Gb/s` : `${Math.round(mbps)} Mb/s`;

/** A Wi-Fi frequency's band. */
export const bandOf = (mhz: number): string => {
  if (mhz < 3000) {
    return "2.4 GHz";
  }
  return mhz < 5925 ? "5 GHz" : "6 GHz";
};

/** What the bar item shows: the link, its tooltip, and whether the internet is reached. */
export type Shown = { link: Link; label: string; online: boolean };

const WIRED: Link = { kind: LinkKind.Wired, name: "" };
const NONE: Link = { kind: LinkKind.None };

const nameOf = (link: Link): string => {
  switch (link.kind) {
    case LinkKind.None:
      return "Offline";
    case LinkKind.Wired:
      return "Wired";
    case LinkKind.Wifi:
      return `Wi-Fi, ${signalOf(link.strength)} signal: ${link.ssid}`;
    case LinkKind.Other:
      return `Network: ${link.name}`;
  }
};

/**
 * The item for the service's reading. A cable that is in shows as wired when
 * the service reports no link, as iwd and wpa_supplicant never do.
 */
export const shownOf = (reading: Result<Network, SystemError> | undefined, cabled: boolean): Shown => {
  if (reading === undefined) {
    return cabled
      ? { label: "Wired", link: WIRED, online: true }
      : { label: "Reading the network", link: NONE, online: true };
  }
  return reading.match({
    Err: (error): Shown =>
      cabled
        ? { label: "Wired", link: WIRED, online: true }
        : { label: `Network unavailable: ${error.message}`, link: NONE, online: false },
    Ok: ({ connectivity, link }): Shown => {
      const online = connectivity !== Connectivity.Limited && connectivity !== Connectivity.Portal;
      const shown = cabled && link.kind === LinkKind.None ? WIRED : link;
      const cable = cabled && shown.kind !== LinkKind.Wired ? "; Wired" : "";
      const named = `${nameOf(shown)}${cable}`;
      return { label: online ? named : `${named}, no internet`, link: shown, online };
    },
  });
};

/** A row of details: its label and its values. */
export type Detail = [string, readonly string[]];

/** Interface `name`'s addresses and gateway, leaving out what is unknown. */
export const addressRowsOf = (addresses: ReadonlyMap<string, Addressing> | undefined, name: string): Detail[] => {
  const addressing = addresses?.get(name);
  if (addressing === undefined) {
    return [];
  }
  return [
    ...(addressing.ipv4.length > 0 ? [["IPv4 address", addressing.ipv4] as Detail] : []),
    ...(addressing.ipv6.length > 0 ? [["IPv6 address", addressing.ipv6] as Detail] : []),
    ...(addressing.gateway === undefined ? [] : [["Gateway", [addressing.gateway]] as Detail]),
  ];
};

/** A new secured network, whose passphrase the service does not know. */
export const needsPassphrase = (network: WifiNetwork): boolean => network.secured && network.profile === undefined;

/** The connection at a glance: that it is in use, its signal and its band. */
export const summaryOf = (connection: WifiConnection): string =>
  [
    "Connected",
    `${signalOf(connection.strength)} signal`,
    ...(connection.frequency === undefined ? [] : [bandOf(connection.frequency)]),
  ].join(" · ");
