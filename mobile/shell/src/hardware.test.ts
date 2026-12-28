import { describe, expect, test } from "bun:test";

import {
  batteryMah,
  cameras,
  chip,
  cores,
  decimalBytes,
  diskBytes,
  memoryBytes,
  screenMode,
  sysText,
} from "./hardware";

describe("hardware", () => {
  test("a devicetree string ends in NUL and may list several", () => {
    expect(sysText("Fairphone 4\0")).toBe("Fairphone 4");
    expect(sysText("\n")).toBeUndefined();
  });

  test("the chip joins family and machine, either alone", () => {
    expect(chip("Snapdragon\n", "SM7225\n")).toBe("Snapdragon SM7225");
    expect(chip("", "SM7225\n")).toBe("SM7225");
    expect(chip("", "")).toBeUndefined();
  });

  test("cores count the possible CPUs", () => {
    expect(cores("0-7\n")).toBe(8);
    expect(cores("0-3,6-7\n")).toBe(6);
    expect(cores("0\n")).toBe(1);
    expect(cores("")).toBeUndefined();
  });

  test("memory is MemTotal in bytes", () => {
    expect(memoryBytes("MemTotal:        5526244 kB\nMemFree: 1 kB\n")).toBe(5526244 * 1024);
    expect(memoryBytes("MemFree: 1 kB\n")).toBeUndefined();
  });

  test("storage adds the real disks, not loop, RAM, zram or tiny LUNs", () => {
    const disks = [
      { name: "loop0", sectors: 5679480 },
      { name: "ram0", sectors: 8192 },
      { name: "zram0", sectors: 0 },
      { name: "sda", sectors: 245915648 },
      { name: "sdb", sectors: 16384 },
      { name: "nvme0n1", sectors: 1000215216 },
    ];
    expect(diskBytes(disks)).toBe((245915648 + 1000215216) * 512);
    expect(diskBytes([{ name: "loop0", sectors: 10 }])).toBeUndefined();
  });

  test("bytes read as phones print them, in decimal units", () => {
    expect(decimalBytes(5526244 * 1024)).toBe("5.7 GB");
    expect(decimalBytes(245915648 * 512)).toBe("126 GB");
    expect(decimalBytes(2_000_000_000_000)).toBe("2 TB");
  });

  test("the screen is the first mode of the first connected panel", () => {
    expect(
      screenMode([
        { status: "unknown\n", modes: "" },
        { status: "connected\n", modes: "1080x2340\n720x1560\n" },
      ]),
    ).toBe("1080 × 2340");
    expect(screenMode([{ status: "disconnected\n", modes: "1920x1080\n" }])).toBeUndefined();
  });

  test("the battery's design capacity reads in mAh, from µAh", () => {
    expect(batteryMah("3905000\n")).toBe(3905);
    expect(batteryMah("")).toBeUndefined();
  });

  test("cameras are the sensors among the video subdevices, counted", () => {
    expect(cameras(["imx576 2-0010\n", "imx582 0-001a\n", "imx582 1-001a\n", "msm_csid0\n", "msm_csiphy1\n"])).toBe(
      "IMX576, IMX582 ×2",
    );
    expect(cameras(["msm_csid0\n"])).toBeUndefined();
  });
});
