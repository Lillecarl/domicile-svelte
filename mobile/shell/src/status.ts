/** The status bar's icons, as Nerd Font glyphs. */

// md-wifi_strength_1..4.
const WIFI = ["\u{f091f}", "\u{f0922}", "\u{f0925}", "\u{f0928}"] as const;
// md-signal_cellular_outline, _1, _2, _3.
const CELL = ["\u{f08bf}", "\u{f08bc}", "\u{f08bd}", "\u{f08be}"] as const;
// md-signal_off.
const NO_SERVICE = "\u{f0783}";

/** Wi-Fi in quarters of `strength`, 0 to 1. */
export const wifiIcon = (strength: number): string => WIFI[Math.max(0, Math.min(3, Math.floor(strength * 4)))];

/**
 * Bars for `signal`, 0 to 100 as ModemManager gives it; no service while
 * not registered (undefined). Zero bars is the outline: registered, no signal.
 */
export const cellIcon = (signal: number | undefined): string => {
  if (signal === undefined) {
    return NO_SERVICE;
  }
  return CELL[Math.max(0, Math.min(3, Math.ceil(signal / 33.4)))];
};
