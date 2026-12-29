/**
 * WireGuard tunnels, as plugd's wireguard plugin (dev.lillecarl.plugd.WireGuard1)
 * reads them from the kernel. Absent on a machine without plugd; the panel
 * then shows no tunnel section.
 */
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";
import { every, failed, rerun } from "@domicile-svelte/svelte";

import type { Detail } from "./network";

/** plugd names the bus after the plugin, `wireguard`: not `WireGuard`. */
export const SERVICE = "dev.lillecarl.plugd.Wireguard";
export const PATH = "/dev/lillecarl/plugd/wireguard";
export const INTERFACE = "dev.lillecarl.plugd.WireGuard1";

export type Tunnel = {
  name: string;
  up: boolean;
  /** `host:port` of the peer with the newest handshake; empty without one. */
  endpoint: string;
  /** The newest handshake, in Unix seconds; 0 is never. */
  handshakeS: number;
  rxBytes: number;
  txBytes: number;
  peers: number;
};

/**
 * A handshake renews every two minutes while traffic flows. One older than
 * three minutes (the protocol's reject-after time) means the peer stopped
 * answering.
 */
export const STALE_S = 180;

/** The tunnels in a `Tunnels` reply body, `a(sbsttti)`; undefined for any other shape. */
export const tunnelsOf = (body: readonly unknown[]): Tunnel[] | undefined => {
  const [rows] = body;
  if (!Array.isArray(rows)) return undefined;
  const tunnels: Tunnel[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 7) return undefined;
    const [name, up, endpoint, handshakeS, rxBytes, txBytes, peers] = row as unknown[];
    if (
      typeof name !== "string" ||
      typeof up !== "boolean" ||
      typeof endpoint !== "string" ||
      [handshakeS, rxBytes, txBytes, peers].some((each) => typeof each !== "number" && typeof each !== "bigint")
    )
      return undefined;
    tunnels.push({
      name,
      up,
      endpoint,
      handshakeS: Number(handshakeS),
      rxBytes: Number(rxBytes),
      txBytes: Number(txBytes),
      peers: Number(peers),
    });
  }
  return tunnels;
};

const ago = (seconds: number): string => {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
};

const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];

export const bytesOf = (bytes: number): string => {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${value} B` : `${value.toFixed(1)} ${UNITS[unit]}`;
};

/** The line under the tunnel's name, at Unix time `nowS`. */
export const summaryOf = (tunnel: Tunnel, nowS: number): string => {
  if (!tunnel.up) return "Off";
  if (tunnel.handshakeS === 0) return "No handshake yet";
  const age = nowS - tunnel.handshakeS;
  return age > STALE_S ? `No answer, last handshake ${ago(age)}` : `Connected, handshake ${ago(age)}`;
};

export const tunnelRowsOf = (tunnel: Tunnel): Detail[] => [
  ...(tunnel.endpoint === "" ? [] : ([["Endpoint", [tunnel.endpoint]]] satisfies Detail[])),
  ["Received", [bytesOf(tunnel.rxBytes)]],
  ["Sent", [bytesOf(tunnel.txBytes)]],
  ["Peers", [String(tunnel.peers)]],
  ["Interface", [tunnel.name]],
];

type WireGuardDesktop = { readonly dbus: Pick<Dbus, "call"> };

const read = async (domicile: WireGuardDesktop): Promise<Tunnel[] | undefined> =>
  (
    await domicile.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path: PATH,
      interface: INTERFACE,
      member: "Tunnels",
    })
  ).match({ Ok: ({ body }) => tunnelsOf(body), Err: () => undefined });

/** A running watch: `reread` reads now, as after a switch; `stop` ends it. */
export type TunnelWatch = { readonly reread: () => void; readonly stop: () => void };

/**
 * Handshakes and counters change with no signal, so the tunnels are read
 * now and every `ms` until stopped. `undefined`: no plugd answers.
 */
export const watchTunnels = (
  domicile: WireGuardDesktop,
  onTunnels: (tunnels: Tunnel[] | undefined) => void,
  ms = 5000,
): TunnelWatch => {
  let stopped = false;
  const reread = rerun(async () => {
    const tunnels = await read(domicile);
    if (!stopped) onTunnels(tunnels);
  }, failed("[wireguard] read"));
  reread();
  const stop = every(ms, reread);
  return {
    reread,
    stop: () => {
      stopped = true;
      stop();
    },
  };
};

/** Bring a tunnel up or down; the error says why plugd refused. */
export const setTunnel = (domicile: WireGuardDesktop, name: string, up: boolean) =>
  domicile.dbus.call({
    bus: Bus.System,
    destination: SERVICE,
    path: PATH,
    interface: INTERFACE,
    member: "SetUp",
    signature: "sb",
    body: [name, up],
  });
