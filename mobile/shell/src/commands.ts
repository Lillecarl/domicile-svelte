/**
 * `domicile send-shell <command>...` on the phone: what its keys and swipes
 * do, by name, for scripts, agents and testing without a finger.
 */

import { Err, Ok, type Result } from "@cprussin/option-result";
import type { CommandRan } from "@domicile-desktop/sdk/shell-command";
import type { Command } from "@domicile-svelte/svelte/commands";

/** What the phone's commands act on. */
export type PhoneDesk = {
  home: () => void;
  back: () => void;
  recents: () => void;
  drawer: (open: boolean) => void;
  shade: (open: boolean) => void;
  keypad: (open: boolean) => void;
  extensions: (open: boolean) => void;
  power: () => void;
  /** Stops the screen recordings, or starts one when none runs, as the record chord does. */
  record: () => void;
  closeAll: () => void;
  focus: (side: "left" | "right") => void;
  /** What shows, for a script to read: the layers, the windows, the screen. */
  state: () => unknown;
};

const ran = (action: () => void): Result<CommandRan, string> => {
  action();
  return Ok("ran");
};

const openOrClose =
  (usage: string, act: (open: boolean) => void) =>
  ([word]: readonly string[]): Result<CommandRan, string> =>
    word === "open" || word === "close" ? ran(() => act(word === "open")) : Err(`${usage}: open or close`);

export const commandsOf = (desk: PhoneDesk): Record<string, Command> => ({
  home: { usage: "home", description: "Shows the home screen.", run: () => ran(desk.home) },
  back: { usage: "back", description: "Does what the nav bar's back key does.", run: () => ran(desk.back) },
  recents: { usage: "recents", description: "Shows or hides the open apps.", run: () => ran(desk.recents) },
  drawer: {
    usage: "drawer open|close",
    description: "Pulls the app drawer up, or puts it away.",
    run: openOrClose("drawer", desk.drawer),
  },
  shade: {
    usage: "shade open|close",
    description: "Pulls the notification center down, or pushes it up.",
    run: openOrClose("shade", desk.shade),
  },
  keypad: {
    usage: "keypad open|close",
    description: "Opens the T9 keypad over home, or closes it.",
    run: openOrClose("keypad", desk.keypad),
  },
  extensions: {
    usage: "extensions open|close",
    description: "Opens the browser extensions, as Home held does, or closes them.",
    run: openOrClose("extensions", desk.extensions),
  },
  power: {
    usage: "power",
    description: "Presses the power key: the screen goes off, or wakes.",
    run: () => ran(desk.power),
  },
  record: {
    usage: "record",
    description: "Stops the screen recording, or starts one when none runs, as the record chord does.",
    run: () => ran(desk.record),
  },
  "close-all": { usage: "close-all", description: "Closes every open app.", run: () => ran(desk.closeAll) },
  focus: {
    usage: "focus left|right",
    description: "Shows the app beside the one in front.",
    run: ([side]) => (side === "left" || side === "right" ? ran(() => desk.focus(side)) : Err("focus: left or right")),
  },
  state: {
    usage: "state",
    description: "Prints what shows, as JSON: the layers, the windows, the screen.",
    run: () => Ok({ output: JSON.stringify(desk.state()) }),
  },
});
