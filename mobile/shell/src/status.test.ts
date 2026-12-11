import { describe, expect, test } from "bun:test";
import {
  mdSignalCellular1,
  mdSignalCellular2,
  mdSignalCellular3,
  mdSignalCellularOutline,
  mdSignalOff,
  mdWifiStrength1,
  mdWifiStrength3,
  mdWifiStrength4,
} from "@domicile-svelte/theme/glyphs";

import { cellIcon, wifiIcon } from "./status";

describe("status icons", () => {
  test("cellular bars follow the signal; no service while unregistered", () => {
    expect(cellIcon(undefined)).toBe(mdSignalOff);
    expect(cellIcon(0)).toBe(mdSignalCellularOutline);
    expect(cellIcon(20)).toBe(mdSignalCellular1);
    expect(cellIcon(50)).toBe(mdSignalCellular2);
    expect(cellIcon(100)).toBe(mdSignalCellular3);
  });

  test("Wi-Fi in quarters, full at 1", () => {
    expect(wifiIcon(0)).toBe(mdWifiStrength1);
    expect(wifiIcon(0.6)).toBe(mdWifiStrength3);
    expect(wifiIcon(1)).toBe(mdWifiStrength4);
  });
});
