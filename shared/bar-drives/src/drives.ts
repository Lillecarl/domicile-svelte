/**
 * Removable drives and their volumes, read from UDisks2's managed objects as
 * the shell's D-Bus calls return them: a property is `{ signature, value }`,
 * an `ay` an array of bytes. Pure functions.
 */

const UDISKS = "org.freedesktop.UDisks2";
const DRIVE = `${UDISKS}.Drive`;
const BLOCK = `${UDISKS}.Block`;
const FILESYSTEM = `${UDISKS}.Filesystem`;
const ENCRYPTED = `${UDISKS}.Encrypted`;

/** Something a person can mount: a filesystem, or an encrypted one to unlock first. */
export type Volume = {
  /** The block device's object, which mount and unlock requests address. */
  block: string;
  /** Such as `/dev/sde1`. */
  device: string;
  label: string;
  /** The filesystem, such as `vfat`; `crypto_LUKS` while locked. */
  type: string;
  size: number;
  /** Where it is mounted; empty when it is not. */
  mountPoints: string[];
  encrypted: boolean;
  /** An unlocked volume's filesystem block, which is what mounts. */
  cleartext: string | undefined;
};

export type Drive = {
  path: string;
  /** Vendor and model, such as `SanDisk 3.2Gen1`. */
  name: string;
  size: number;
  ejectable: boolean;
  canPowerOff: boolean;
  volumes: Volume[];
};

/** A path's interfaces, each with its properties. */
type Objects = Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, unknown>>>>>>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** `objects`, if it has the shape GetManagedObjects returns. */
export const objectsOf = (body: readonly unknown[]): Objects | undefined => {
  const [objects] = body;
  return isRecord(objects) && Object.values(objects).every(isRecord) ? (objects as Objects) : undefined;
};

const property = (objects: Objects, path: string, iface: string, name: string): unknown => {
  const held = objects[path]?.[iface]?.[name];
  return isRecord(held) && "value" in held ? held["value"] : held;
};
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const number = (value: unknown): number => (typeof value === "number" ? value : 0);
const flag = (value: unknown): boolean => value === true;

/** An `ay` that holds a NUL-ended path, as UDisks2 writes mount points. */
export const bytesText = (value: unknown): string => {
  const bytes = Array.isArray(value) ? value.filter((each): each is number => typeof each === "number") : [];
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(new Uint8Array(end === -1 ? bytes : bytes.slice(0, end)));
};

const mountPointsOf = (objects: Objects, block: string): string[] => {
  const held = property(objects, block, FILESYSTEM, "MountPoints");
  return Array.isArray(held) ? held.map(bytesText).filter((each) => each !== "") : [];
};

/**
 * Where a person's drive is mounted: UDisks2's own place, or the usual
 * others. Anything else, such as `/boot`, is the system's.
 */
const isPersonal = (mountPoint: string): boolean =>
  ["/run/media/", "/media/", "/mnt/"].some((prefix) => mountPoint.startsWith(prefix));

/**
 * The removable drives and the volumes a person can mount on each. A volume
 * UDisks2 hints to ignore or calls the system's is left out. So is a drive
 * the system uses, one with a filesystem mounted outside the usual places,
 * such as a boot stick at `/boot`, and a drive with nothing to mount.
 */
export const drivesOf = (objects: Objects): Drive[] => {
  const paths = Object.keys(objects).toSorted();
  const blocks = paths.filter((path) => objects[path]?.[BLOCK] !== undefined);
  const drives = paths.filter(
    (path) =>
      objects[path]?.[DRIVE] !== undefined &&
      (flag(property(objects, path, DRIVE, "Removable")) || flag(property(objects, path, DRIVE, "MediaRemovable"))),
  );
  return drives.flatMap((path): Drive[] => {
    const own = blocks.filter((block) => property(objects, block, BLOCK, "Drive") === path);
    const usedBySystem = own.some((block) => mountPointsOf(objects, block).some((point) => !isPersonal(point)));
    if (usedBySystem) {
      return [];
    }
    const volumes = own.flatMap((block): Volume[] => {
      const hidden =
        flag(property(objects, block, BLOCK, "HintIgnore")) || flag(property(objects, block, BLOCK, "HintSystem"));
      const encrypted = objects[block]?.[ENCRYPTED] !== undefined;
      if (hidden || (objects[block]?.[FILESYSTEM] === undefined && !encrypted)) {
        return [];
      }
      const cleartext = encrypted
        ? blocks.find((each) => property(objects, each, BLOCK, "CryptoBackingDevice") === block)
        : undefined;
      const shown = cleartext ?? block;
      return [
        {
          block,
          device:
            bytesText(property(objects, block, BLOCK, "PreferredDevice")) ||
            text(property(objects, block, BLOCK, "Device")),
          label: text(property(objects, shown, BLOCK, "IdLabel")),
          type: text(property(objects, shown, BLOCK, "IdType")),
          size: number(property(objects, block, BLOCK, "Size")),
          mountPoints: mountPointsOf(objects, shown),
          encrypted,
          cleartext,
        },
      ];
    });
    if (volumes.length === 0) {
      return [];
    }
    const name = [text(property(objects, path, DRIVE, "Vendor")), text(property(objects, path, DRIVE, "Model"))]
      .filter((part) => part.trim() !== "")
      .join(" ");
    return [
      {
        path,
        name: name || "Drive",
        size: number(property(objects, path, DRIVE, "Size")),
        ejectable: flag(property(objects, path, DRIVE, "Ejectable")),
        canPowerOff: flag(property(objects, path, DRIVE, "CanPowerOff")),
        volumes,
      },
    ];
  });
};

/** A size as people read it, in powers of 1000 as drives are sold: `31 GB`. */
export const sizeOf = (bytes: number): string => {
  const units = ["B", "kB", "MB", "GB", "TB"];
  let size = bytes;
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit += 1;
  }
  return `${size >= 10 || unit === 0 ? Math.round(size) : Math.round(size * 10) / 10} ${units[unit]}`;
};

/** A volume's name: its label, else its size and filesystem. */
export const volumeName = (volume: Volume): string =>
  volume.label ||
  `${sizeOf(volume.size)} ${volume.encrypted && volume.cleartext === undefined ? "encrypted" : volume.type}`;

/** What a notification says of a drive that went away, as it was last seen. */
export const removalOf = (drive: Drive): { summary: string; body: string } => {
  const inUse = drive.volumes.filter(({ mountPoints }) => mountPoints.length > 0).map(volumeName);
  return inUse.length === 0
    ? { summary: `${drive.name} removed`, body: "It was not in use." }
    : {
        summary: `${drive.name} pulled out while in use`,
        body: `${inUse.join(", ")} ${inUse.length === 1 ? "was" : "were"} mounted. Files not yet written to it may be lost.`,
      };
};

/** The drives in `now` that were not in `before`, by path. */
export const plugged = (before: readonly Drive[], now: readonly Drive[]): Drive[] =>
  now.filter(({ path }) => !before.some((each) => each.path === path));
