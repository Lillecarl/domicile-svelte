/**
 * The phone's hardware, read from sysfs and procfs as nixos-facter reads it,
 * never from a tool's output. Each part is unknown where its file is absent.
 */
import type { useDomicile } from "@domicile-svelte/svelte";

export type Hardware = {
  readonly model?: string;
  readonly chip?: string;
  readonly cores?: number;
  readonly memoryBytes?: number;
  readonly storageBytes?: number;
  readonly screen?: string;
  readonly batteryMah?: number;
  readonly cameras?: string;
};

/** A sysfs or devicetree string: devicetree ends each string in NUL. */
export const sysText = (text: string): string | undefined => text.split("\0")[0]?.trim() || undefined;

/** "Snapdragon SM7225" from soc0's family and machine. */
export const chip = (family: string, machine: string): string | undefined =>
  [sysText(family), sysText(machine)].filter((part) => part !== undefined).join(" ") || undefined;

/** How many CPUs a list such as "0-3,6-7" names. */
export const cores = (possible: string): number | undefined => {
  const ranges = possible.trim().split(",").filter(Boolean);
  const count = ranges.reduce((sum, range) => {
    const [first, last = first] = range.split("-").map(Number);
    return sum + last - first + 1;
  }, 0);
  return count > 0 ? count : undefined;
};

export const memoryBytes = (meminfo: string): number | undefined => {
  const found = /^MemTotal:\s+(\d+) kB$/m.exec(meminfo);
  return found === null ? undefined : Number(found[1]) * 1024;
};

/** Smaller block devices are boot and firmware LUNs, not storage. */
const LEAST_DISK_BYTES = 1e9;
const VIRTUAL_DISK = /^(loop|ram|zram|dm-|md)/;

/** The real disks' size together, from each block device's size in 512-byte sectors. */
export const diskBytes = (disks: readonly { name: string; sectors: number }[]): number | undefined => {
  const total = disks
    .filter(({ name, sectors }) => !VIRTUAL_DISK.test(name) && sectors * 512 >= LEAST_DISK_BYTES)
    .reduce((sum, { sectors }) => sum + sectors * 512, 0);
  return total > 0 ? total : undefined;
};

/** "126 GB", in the decimal units phones print storage in. */
export const decimalBytes = (bytes: number): string => {
  const [unit, size] = bytes >= 1e12 ? ["TB", bytes / 1e12] : ["GB", bytes / 1e9];
  return `${size >= 10 ? Math.round(size).toString() : (Math.round(size * 10) / 10).toString()} ${unit}`;
};

/** "1080 × 2340": the preferred mode of the first connected DRM connector. */
export const screenMode = (connectors: readonly { status: string; modes: string }[]): string | undefined => {
  const mode = connectors.find(({ status }) => status.trim() === "connected")?.modes.split("\n")[0];
  return mode === undefined || mode === "" ? undefined : mode.replace("x", " × ");
};

export const batteryMah = (microAmpHours: string): number | undefined => {
  const value = Number.parseInt(microAmpHours, 10);
  return Number.isFinite(value) && value > 0 ? Math.round(value / 1000) : undefined;
};

/** A camera sensor's V4L2 subdevice is named after the sensor and its I2C address, such as "imx582 0-001a". */
const SENSOR = /^(\w+) \d+-[0-9a-f]{4}$/;

/** "IMX576, IMX582 ×2" from the V4L2 subdevice names. */
export const cameras = (names: readonly string[]): string | undefined => {
  const counts = new Map<string, number>();
  for (const name of names) {
    const sensor = SENSOR.exec(name.trim())?.[1]?.toUpperCase();
    if (sensor !== undefined) {
      counts.set(sensor, (counts.get(sensor) ?? 0) + 1);
    }
  }
  return (
    [...counts]
      .sort(([one], [other]) => one.localeCompare(other))
      .map(([sensor, count]) => (count === 1 ? sensor : `${sensor} ×${count.toString()}`))
      .join(", ") || undefined
  );
};

type Files = ReturnType<typeof useDomicile>["files"];

export const readHardware = async (files: Files): Promise<Hardware> => {
  const text = async (path: string) => (await files.readText(path)).unwrapOr("");
  const names = async (dir: string) =>
    (await files.readDir(dir)).match({ Ok: (entries) => entries.map(({ name }) => name), Err: () => [] });
  const under = async (dir: string, file: string) =>
    Promise.all((await names(dir)).map(async (name) => ({ name, text: await text(`${dir}/${name}/${file}`) })));

  const [model, family, machine, possible, meminfo, blocks, drm, supplies, video] = await Promise.all([
    text("/sys/firmware/devicetree/base/model"),
    text("/sys/devices/soc0/family"),
    text("/sys/devices/soc0/machine"),
    text("/sys/devices/system/cpu/possible"),
    text("/proc/meminfo"),
    under("/sys/block", "size"),
    names("/sys/class/drm"),
    under("/sys/class/power_supply", "charge_full_design"),
    under("/sys/class/video4linux", "name"),
  ]);
  const connectors = await Promise.all(
    drm
      .filter((name) => name.includes("-"))
      .map(async (name) => ({
        status: await text(`/sys/class/drm/${name}/status`),
        modes: await text(`/sys/class/drm/${name}/modes`),
      })),
  );
  const storage = diskBytes(blocks.map(({ name, text }) => ({ name, sectors: Number.parseInt(text, 10) || 0 })));
  return {
    model: sysText(model) ?? sysText(await text("/sys/class/dmi/id/product_name")),
    chip: chip(family, machine),
    cores: cores(possible),
    memoryBytes: memoryBytes(meminfo),
    storageBytes: storage,
    screen: screenMode(connectors),
    batteryMah: supplies.map(({ text }) => batteryMah(text)).find((mah) => mah !== undefined),
    cameras: cameras(video.map(({ text }) => text)),
  };
};
