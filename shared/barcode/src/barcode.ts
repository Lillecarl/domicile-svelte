/**
 * The web's `BarcodeDetector` for any app with a camera. The engine has none
 * on Linux (fp4, 2026-12-29: `typeof BarcodeDetector` was "undefined"), so
 * zxing-cpp as WebAssembly stands in until it does.
 */
import { BarcodeDetector as Zxing, prepareZXingModule } from "barcode-detector/ponyfill";
// zxing's default fetches the binary from a CDN. Vite 8 has no `?inline` for
// WebAssembly, so the app's own config inlines it: `assetsInlineLimit`.
import readerWasm from "zxing-wasm/reader/zxing_reader.wasm?url";

import { type BarcodeFormat, type Detector, type DetectorClass, pickDetector } from "./detector";

export type { BarcodeFormat, DetectedBarcode, Detector } from "./detector";
export { type Frames, watchCodes } from "./watch";

const binaryOf = (dataUrl: string): ArrayBuffer => {
  // An app module is one file: a URL to a second one would not load.
  if (!dataUrl.startsWith("data:")) throw new Error("the app's Vite config must inline zxing's WebAssembly");
  return Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (char) => char.charCodeAt(0)).buffer;
};

let prepared = false;
const zxing = (): DetectorClass => {
  if (!prepared) {
    prepareZXingModule({ overrides: { wasmBinary: binaryOf(readerWasm) } });
    prepared = true;
  }
  return Zxing;
};

/** A detector for `formats`, QR codes when none are named. */
export const barcodeDetector = (formats: BarcodeFormat[] = ["qr_code"]): Promise<Detector> =>
  pickDetector(formats, (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector, zxing);
