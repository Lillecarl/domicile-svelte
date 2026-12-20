import type { Theme } from "@domicile-svelte/theme";
import type { ITheme } from "@xterm/xterm";

/**
 * The page's theme as xterm draws it: its background, text, cursor and
 * selection, and the 16 ANSI colors from its palette. Black and white are the
 * palette's own in a light scheme too, so `ls --color` reads as it does in
 * any terminal; bright black is the scheme's gray, which reads on black.
 */
export const terminalColors = (theme: Theme): ITheme => {
  const { palette: p, ui } = theme;
  return {
    background: ui["ui.global.normal.background"],
    foreground: ui["ui.global.normal.foreground"],
    cursor: ui["ui.accent.normal"],
    cursorAccent: ui["ui.global.normal.background"],
    selectionBackground: ui["ui.selection.background"],
    selectionForeground: ui["ui.selection.foreground"],
    black: p.black.normal,
    red: p.red.normal,
    green: p.green.normal,
    yellow: p.yellow.normal,
    blue: p.blue.normal,
    magenta: p.magenta.normal,
    cyan: p.cyan.normal,
    white: p.white.normal,
    brightBlack: p.gray.normal,
    brightRed: p.red.bright,
    brightGreen: p.green.bright,
    brightYellow: p.yellow.bright,
    brightBlue: p.blue.bright,
    brightMagenta: p.magenta.bright,
    brightCyan: p.cyan.bright,
    brightWhite: p.white.bright,
  };
};
