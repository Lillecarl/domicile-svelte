import { describe, expect, test } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { Bus, type DbusBody, FileType, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

import {
  bytesOf,
  downloadOffers,
  importOffer,
  importTunnel,
  isInterfaceName,
  isWgQuick,
  newOffers,
  offerOf,
  STALE_S,
  summaryOf,
  type Tunnel,
  tunnelRowsOf,
  tunnelsOf,
} from "./wireguard";

const backbone: Tunnel = {
  name: "backbone",
  up: true,
  endpoint: "192.0.2.2:51820",
  handshakeS: 1000,
  rxBytes: 105,
  txBytes: 3 * 1024 * 1024,
  peers: 2,
};

describe("tunnelsOf", () => {
  test("reads each struct, 64-bit numbers as bigints too", () => {
    expect(tunnelsOf([[["backbone", true, "192.0.2.2:51820", 1000n, 105n, 3145728n, 2]]])).toEqual([backbone]);
  });

  test("refuses another shape", () => {
    expect(tunnelsOf([[["backbone", true]]])).toBeUndefined();
    expect(tunnelsOf([])).toBeUndefined();
  });
});

describe("summaryOf", () => {
  test("names the handshake's age while fresh", () => {
    expect(summaryOf(backbone, 1042)).toBe("Connected, handshake 42 s ago");
  });

  test("says the peer stopped answering past the reject time", () => {
    expect(summaryOf(backbone, 1000 + STALE_S + 120)).toBe("No answer, last handshake 5 min ago");
  });

  test("a tunnel down or never shaken", () => {
    expect(summaryOf({ ...backbone, up: false }, 1042)).toBe("Off");
    expect(summaryOf({ ...backbone, handshakeS: 0 }, 1042)).toBe("No handshake yet");
  });
});

test("the rows leave out a missing endpoint", () => {
  expect(bytesOf(105)).toBe("105 B");
  expect(tunnelRowsOf(backbone)[0]).toEqual(["Endpoint", ["192.0.2.2:51820"]]);
  expect(tunnelRowsOf({ ...backbone, endpoint: "" }).map(([label]) => label)).toEqual([
    "Received",
    "Sent",
    "Peers",
    "Interface",
  ]);
});

describe("downloadOffers", () => {
  const entry = (name: string, fileType = FileType.File) => ({ name, fileType });
  type Entries = { name: string; fileType: FileType }[];
  const files = (entries: Entries | undefined) => ({
    readDir: async (path: string) => {
      expect(path).toBe("Downloads");
      return entries === undefined
        ? Err<Entries, SystemError>({ kind: SystemErrorKind.NotFound, message: "no Downloads" })
        : Ok<Entries, SystemError>(entries);
    },
  });

  test("offers each wg-quick file as the tunnel its name makes", async () => {
    const found = [entry("home.conf"), entry("notes.txt"), entry("a.conf", FileType.Directory), entry("away.conf")];
    expect(await downloadOffers(files(found))).toEqual([
      { path: "Downloads/away.conf", name: "away" },
      { path: "Downloads/home.conf", name: "home" },
    ]);
  });

  test("leaves out a name no interface can have", async () => {
    const found = [entry("a name with spaces.conf"), entry("sixteen-chars-xx.conf"), entry("fifteen-chars-x.conf")];
    expect(await downloadOffers(files(found))).toEqual([
      { path: "Downloads/fifteen-chars-x.conf", name: "fifteen-chars-x" },
    ]);
  });

  test("offers nothing without a Downloads folder", async () => {
    expect(await downloadOffers(files(undefined))).toEqual([]);
  });
});

describe("importing", () => {
  const CONFIG = "[Interface]\nPrivateKey = x\n";
  const desktop = (read: string | undefined) => {
    const calls: unknown[] = [];
    return {
      calls,
      dbus: {
        call: async (message: unknown) => {
          calls.push(message);
          return Ok<DbusBody, SystemError>({ signature: "", body: [] });
        },
      },
      files: {
        readText: async (path: string) =>
          read === undefined
            ? Err<string, SystemError>({ kind: SystemErrorKind.NotFound, message: `no ${path}` })
            : Ok<string, SystemError>(read),
      },
    };
  };
  const importCall = (name: string, config: string) => ({
    bus: Bus.System,
    destination: "dev.lillecarl.plugd.Wireguard",
    path: "/dev/lillecarl/plugd/wireguard",
    interface: "dev.lillecarl.plugd.WireGuard1",
    member: "Import",
    signature: "ss",
    body: [name, config],
  });

  test("importTunnel hands the name and the text to plugd", async () => {
    const domicile = desktop(undefined);
    expect((await importTunnel(domicile, "scanned", CONFIG)).isOk()).toBe(true);
    expect(domicile.calls).toEqual([importCall("scanned", CONFIG)]);
  });

  test("importOffer imports the file's text, and a file it cannot read imports nothing", async () => {
    const domicile = desktop(CONFIG);
    await importOffer(domicile, { path: "Downloads/home.conf", name: "home" });
    expect(domicile.calls).toEqual([importCall("home", CONFIG)]);
    const unread = desktop(undefined);
    expect((await importOffer(unread, { path: "Downloads/home.conf", name: "home" })).isErr()).toBe(true);
    expect(unread.calls).toEqual([]);
  });

  test("isWgQuick knows a wg-quick file by its first section", () => {
    expect(isWgQuick(CONFIG)).toBe(true);
    expect(isWgQuick("# phone\n\n  [Interface]\nAddress = 10.0.0.2/32\n")).toBe(true);
    expect(isWgQuick("https://example.org/[Interface]")).toBe(false);
    expect(isWgQuick("[Peer]\nPublicKey = x\n")).toBe(false);
  });

  test("isInterfaceName takes what Linux and plugd take", () => {
    expect(isInterfaceName("fifteen-chars-x")).toBe(true);
    expect(isInterfaceName("sixteen-chars-xx")).toBe(false);
    expect(isInterfaceName("a b")).toBe(false);
    expect(isInterfaceName("")).toBe(false);
  });
});

test("offerOf names the tunnel after a chosen file, or refuses a name no interface can have", () => {
  expect(offerOf("/home/me/Documents/away.conf")).toEqual({ path: "/home/me/Documents/away.conf", name: "away" });
  expect(offerOf("Downloads/home.conf")).toEqual({ path: "Downloads/home.conf", name: "home" });
  expect(offerOf("/home/me/a name with spaces.conf")).toBeUndefined();
  expect(offerOf("/home/me/notes.txt")).toBeUndefined();
});

test("a file whose tunnel exists is no new offer", () => {
  const offers = [
    { path: "Downloads/backbone.conf", name: "backbone" },
    { path: "Downloads/home.conf", name: "home" },
  ];
  expect(newOffers(offers, [backbone])).toEqual([{ path: "Downloads/home.conf", name: "home" }]);
});
