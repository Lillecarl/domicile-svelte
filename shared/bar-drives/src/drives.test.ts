import { expect, test } from "bun:test";

import { bytesText, drivesOf, objectsOf, plugged, removalOf, sizeOf, volumeName } from "./drives";

const U = "org.freedesktop.UDisks2";
const v = (signature: string, value: unknown) => ({ signature, value });
const path = (raw: string) => [...new TextEncoder().encode(raw), 0];
const drive = (removable: boolean, more: Record<string, unknown> = {}) => ({
  [`${U}.Drive`]: {
    Vendor: v("s", "SanDisk"),
    Model: v("s", "3.2Gen1"),
    Removable: v("b", removable),
    MediaRemovable: v("b", removable),
    Ejectable: v("b", true),
    CanPowerOff: v("b", true),
    Size: v("t", 15_401_484_288),
    ...more,
  },
});
const block = (owner: string, more: Record<string, unknown> = {}) => ({
  Drive: v("o", owner),
  Device: v("ay", path("/dev/x")),
  PreferredDevice: v("ay", path("/dev/x")),
  IdLabel: v("s", ""),
  IdType: v("s", "vfat"),
  Size: v("t", 1_406_533_632),
  HintIgnore: v("b", false),
  HintSystem: v("b", false),
  CryptoBackingDevice: v("o", "/"),
  ...more,
});
const fs = (...mounts: string[]) => ({ [`${U}.Filesystem`]: { MountPoints: v("aay", mounts.map(path)) } });

const D = "/org/freedesktop/UDisks2/drives/";
const B = "/org/freedesktop/UDisks2/block_devices/";
const objects = {
  // The boot stick: its EFI partition is the system's /boot.
  [`${D}boot`]: drive(true),
  [`${B}sdd1`]: { [`${U}.Block`]: block(`${D}boot`, { HintIgnore: v("b", true) }), ...fs("/boot") },
  // An installer stick: the ISO mounts, its EFI image is hidden.
  [`${D}sandisk`]: drive(true),
  [`${B}sde`]: { [`${U}.Block`]: block(`${D}sandisk`, { IdType: v("s", "iso9660") }), [`${U}.PartitionTable`]: {} },
  [`${B}sde1`]: {
    [`${U}.Block`]: block(`${D}sandisk`, {
      IdLabel: v("s", "nixos-minimal"),
      IdType: v("s", "iso9660"),
      PreferredDevice: v("ay", path("/dev/sde1")),
    }),
    ...fs("/run/media/me/nixos-minimal"),
  },
  [`${B}sde2`]: { [`${U}.Block`]: block(`${D}sandisk`, { HintIgnore: v("b", true) }), ...fs() },
  // An internal disk.
  [`${D}ssd`]: drive(false),
  [`${B}sda1`]: { [`${U}.Block`]: block(`${D}ssd`), ...fs() },
  // An encrypted stick, unlocked: its filesystem is on the cleartext block.
  [`${D}secret`]: drive(true),
  [`${B}sdf1`]: { [`${U}.Block`]: block(`${D}secret`, { IdType: v("s", "crypto_LUKS") }), [`${U}.Encrypted`]: {} },
  [`${B}dm_2d9`]: {
    [`${U}.Block`]: block("/", {
      CryptoBackingDevice: v("o", `${B}sdf1`),
      IdLabel: v("s", "Backups"),
      IdType: v("s", "ext4"),
    }),
    ...fs(),
  },
};

test("only removable drives a person uses show, with their mountable volumes", () => {
  const drives = drivesOf(objects);
  expect(
    drives.map(({ path, volumes }) => [path.replace(D, ""), volumes.map(({ block }) => block.replace(B, ""))]),
  ).toEqual([
    ["sandisk", ["sde1"]],
    ["secret", ["sdf1"]],
  ]);
  expect(drives[0]).toMatchObject({ name: "SanDisk 3.2Gen1", ejectable: true, canPowerOff: true });
  expect(drives[0]?.volumes[0]).toMatchObject({
    device: "/dev/sde1",
    label: "nixos-minimal",
    type: "iso9660",
    mountPoints: ["/run/media/me/nixos-minimal"],
    encrypted: false,
  });
});

test("an unlocked encrypted volume reads as its filesystem", () => {
  const [, secret] = drivesOf(objects);
  expect(secret?.volumes[0]).toMatchObject({
    encrypted: true,
    cleartext: `${B}dm_2d9`,
    label: "Backups",
    type: "ext4",
    mountPoints: [],
  });
});

test("a locked one is named by its size", () => {
  const locked = { ...objects, [`${B}dm_2d9`]: undefined } as unknown as typeof objects;
  const volume = drivesOf(locked)[1]?.volumes[0];
  expect(volume?.cleartext).toBeUndefined();
  expect(volume === undefined ? "" : volumeName(volume)).toBe("1.4 GB encrypted");
});

test("the reply's shape is checked, bytes read to their NUL, sizes read as sold", () => {
  expect(objectsOf([objects])).toBe(objects);
  expect(objectsOf(["no"])).toBeUndefined();
  expect(bytesText(path("/boot"))).toBe("/boot");
  expect([sizeOf(31_037_849_600), sizeOf(1_406_533_632), sizeOf(512)]).toEqual(["31 GB", "1.4 GB", "512 B"]);
});

test("a drive that goes away is reported, with a warning when it was in use", () => {
  const [sandisk, secret] = drivesOf(objects);
  expect(sandisk === undefined ? undefined : removalOf(sandisk)).toEqual({
    summary: "SanDisk 3.2Gen1 pulled out while in use",
    body: "nixos-minimal was mounted. Files not yet written to it may be lost.",
  });
  expect(secret === undefined ? undefined : removalOf(secret)).toEqual({
    summary: "SanDisk 3.2Gen1 removed",
    body: "It was not in use.",
  });
});

test("a drive plugged in is one not there before", () => {
  const [sandisk, secret] = drivesOf(objects);
  if (sandisk === undefined || secret === undefined) {
    throw new Error("the fixture has two drives");
  }
  expect(plugged([sandisk], [sandisk, secret])).toEqual([secret]);
  expect(plugged([sandisk, secret], [sandisk])).toEqual([]);
});
