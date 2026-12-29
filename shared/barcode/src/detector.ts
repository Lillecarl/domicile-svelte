import type { BarcodeFormat, DetectedBarcode } from "barcode-detector/ponyfill";

export type { BarcodeFormat, DetectedBarcode };

/** What an app calls: the web's `BarcodeDetector.detect`. */
export type Detector = { detect(image: ImageBitmapSource): Promise<DetectedBarcode[]> };

/** The web's `BarcodeDetector` class, the engine's or zxing's. */
export type DetectorClass = {
  new (options: { formats: BarcodeFormat[] }): Detector;
  getSupportedFormats(): Promise<readonly BarcodeFormat[]>;
};

/**
 * A detector for `formats`: the engine's own when it reads them all, else
 * the one `fallback` gives. `fallback` runs only then, so an engine with its
 * own never loads zxing's WebAssembly.
 */
export const pickDetector = async (
  formats: BarcodeFormat[],
  native: DetectorClass | undefined,
  fallback: () => DetectorClass,
): Promise<Detector> => {
  if (native !== undefined) {
    const supported = await native.getSupportedFormats();
    if (formats.every((format) => supported.includes(format))) return new native({ formats });
  }
  const Zxing = fallback();
  return new Zxing({ formats });
};
