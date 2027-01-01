// sRGB hex and HSL, as tinted8's builder specification computes with them:
// S and L in [0, 1], hue in degrees, clamped after each operation.

export type Hsl = { h: number; s: number; l: number };

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(Math.max(x, lo), hi);

const channels = (hex: string): [number, number, number] => {
  const match = /^#?([0-9a-f]{6})$/iu.exec(hex.trim());
  if (match === null) throw new Error(`not a #rrggbb colour: ${hex}`);
  const value = Number.parseInt(match[1] ?? "", 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
};

/** `#rrggbb` in lower case, or an error for anything else. */
export const normalHex = (hex: string): string => {
  const [r, g, b] = channels(hex);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
};

export const toHsl = (hex: string): Hsl => {
  const [r, g, b] = channels(hex).map((c) => c / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: clamp(s), l };
};

export const fromHsl = ({ h, s, l }: Hsl): string => {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return `#${[r, g, b]
    .map((v) =>
      Math.round((v + m) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};

/** WCAG relative luminance, 0 for black to 1 for white. */
export const luminance = (hex: string): number => {
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = channels(hex).map((c) => linear(c / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio, from 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** What WCAG AA asks of text that is not large. */
export const READS = 4.5;

const mixed = (from: string, to: string, part: number): string => {
  const [a, b] = [channels(from), channels(to)];
  return `#${a
    .map((c, at) => Math.round(c + ((b[at] ?? c) - c) * part))
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")}`;
};

/** `hex`, moved toward `end` no further than it takes to contrast with every one of `others`. */
export const moved = (hex: string, end: string, others: readonly string[]): string => {
  for (let step = 0; step < 20; step += 1) {
    const at = step === 0 ? normalHex(hex) : mixed(hex, end, step / 20);
    if (others.every((other) => contrast(at, other) >= READS)) return at;
  }
  return normalHex(end);
};

/** `text`, darker or lighter only as far as it takes to read on every one of `backgrounds`. */
export const legible = (text: string, backgrounds: readonly [string, ...string[]]): string =>
  moved(text, readableOn(backgrounds[0], ["#000000", "#ffffff"]), backgrounds);

/** Whichever of `candidates` reads best on `background`. */
export const readableOn = (background: string, candidates: readonly string[]): string =>
  candidates.reduce((best, next) => (contrast(next, background) > contrast(best, background) ? next : best));
