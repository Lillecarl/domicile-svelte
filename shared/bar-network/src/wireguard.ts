/**
 * WireGuard tunnels, as plugd's wireguard plugin (dev.lillecarl.plugd.WireGuard1)
 * reads them from the kernel. Absent on a machine without plugd; the panel
 * then shows no tunnel section.
 */
import { Err, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { Bus, FileType, type SystemError } from "@domicile-desktop/sdk/system";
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

/** The folder a browser saves into, relative to the home. */
export const DOWNLOADS = "Downloads";
const CONF = ".conf";
/** A Linux interface name, which plugd's Import checks too. */
const IFNAME = /^[A-Za-z0-9_=+.-]{1,15}$/;
/** A name a tunnel can have. */
export const isInterfaceName = (name: string): boolean => IFNAME.test(name);

/** A wg-quick file the panel offers to import, and the tunnel it becomes. */
export type Offer = { path: string; name: string };

/**
 * The wg-quick file at `path` as an offer: its name without `.conf` is the
 * interface name, as NetworkManager's importer takes it. None for another
 * file, or a name no interface can have.
 */
export const offerOf = (path: string): Offer | undefined => {
  const file = path.slice(path.lastIndexOf("/") + 1);
  const name = file.slice(0, -CONF.length);
  return file.endsWith(CONF) && isInterfaceName(name) ? { path, name } : undefined;
};

/** Each wg-quick file in Downloads that `offerOf` takes. */
export const downloadOffers = async (files: Pick<Files, "readDir">): Promise<Offer[]> =>
  (await files.readDir(DOWNLOADS)).match({
    Ok: (entries) =>
      entries
        .filter(({ fileType }) => fileType === FileType.File)
        .flatMap(({ name }) => offerOf(`${DOWNLOADS}/${name}`) ?? [])
        .sort((a, b) => a.name.localeCompare(b.name)),
    Err: () => [],
  });

/** The offers that would make a new tunnel: plugd refuses a name that exists. */
export const newOffers = (offers: readonly Offer[], tunnels: readonly Tunnel[]): Offer[] =>
  offers.filter((offer) => !tunnels.some(({ name }) => name === offer.name));

/** Whether `text` is a wg-quick file: its first section is `[Interface]`. */
export const isWgQuick = (text: string): boolean =>
  text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "" && !line.startsWith("#")) === "[Interface]";

type Imported = Result<NonNullable<unknown>, SystemError>;

/** Import the wg-quick text `config` into NetworkManager as tunnel `name`; the error says why it failed. */
export const importTunnel = (domicile: WireGuardDesktop, name: string, config: string): Promise<Imported> =>
  domicile.dbus.call({
    bus: Bus.System,
    destination: SERVICE,
    path: PATH,
    interface: INTERFACE,
    member: "Import",
    signature: "ss",
    body: [name, config],
  });

/** Import `offer`'s file through plugd; the error says why it failed. */
export const importOffer = async (
  domicile: WireGuardDesktop & { readonly files: Pick<Files, "readText"> },
  offer: Offer,
): Promise<Imported> =>
  (await domicile.files.readText(offer.path)).match<Promise<Imported>>({
    Ok: (config) => importTunnel(domicile, offer.name, config),
    Err: async (error) => Err(error),
  });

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
