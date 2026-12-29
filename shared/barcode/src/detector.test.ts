import { expect, test } from "bun:test";

import { type BarcodeFormat, type DetectorClass, pickDetector } from "./detector";

const detectorClass = (name: string, supported: BarcodeFormat[], made: string[]): DetectorClass =>
  class {
    static getSupportedFormats = async () => supported;
    constructor(options: { formats: BarcodeFormat[] }) {
      made.push(`${name} ${options.formats.join(",")}`);
    }
    detect = async () => [];
  };

test("the engine's own detector reads the formats when it can", async () => {
  const made: string[] = [];
  let loaded = false;
  await pickDetector(["qr_code"], detectorClass("engine", ["qr_code", "ean_13"], made), () => {
    loaded = true;
    return detectorClass("zxing", [], made);
  });
  expect(made).toEqual(["engine qr_code"]);
  expect(loaded).toBe(false);
});

test("zxing reads them when the engine has no detector or lacks a format", async () => {
  const made: string[] = [];
  const zxing = () => detectorClass("zxing", [], made);
  await pickDetector(["qr_code"], undefined, zxing);
  await pickDetector(["qr_code", "aztec"], detectorClass("engine", ["qr_code"], made), zxing);
  expect(made).toEqual(["zxing qr_code", "zxing qr_code,aztec"]);
});
