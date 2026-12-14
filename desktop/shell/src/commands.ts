/**
 * `domicile send-shell <command>...`: the shell's actions by name, as niri msg
 * has them, for scripts, gestures and testing without the keyboard.
 */

import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { CommandRan } from "@domicile-desktop/sdk/shell-command";
import { schemeNamed, SCHEMES } from "@domicile-svelte/theme/schemes";
import type { Follower, FrameTrace } from "@domicile-svelte/windows";

import type { Layout } from "./keys";
import { parseSize, virtualMonitors } from "./virtual-monitors";

/** A bar panel a command opens or closes. */
export type Panel = "notifications" | "cast" | "downloads" | "nightLight" | "monitor";

/** What the commands act on. */
export type CommandDesk = {
  domicile: Domicile;
  layout: () => Layout | undefined;
  screens: () => readonly { name: string }[];
  toggleLauncher: () => void;
  panel: (name: Panel) => { toggle: () => void } | undefined;
  media: () => { playPause: () => void; next: () => void; previous: () => void } | undefined;
  setLetGoAfter: (ms: number) => void;
  setSettle: (ms: number) => void;
  /** The layout's frame trace. */
  trace: Pick<FrameTrace, "on" | "start" | "mark" | "still" | "stop">;
  theme: DeskScheme;
  pickTheme: () => void;
};

/** The desk's colour scheme, by tinted-theming's slug. */
export type DeskScheme = {
  /** The scheme the desk wears. */
  readonly worn: string;
  /** The config's `theme`. */
  readonly configured: string;
  /** The scheme chosen over the config's until the shell restarts, or undefined to wear the config's. */
  chosen: string | undefined;
};

export type Command = {
  usage: string;
  description: string;
  run: (args: readonly string[]) => Result<CommandRan, string> | Promise<Result<CommandRan, string>>;
  /**
   * What it does when agent seat `agent` sends it, on the agent's own desk.
   * A command without one acts on the user's desk, so an agent's is refused.
   */
  forAgent?: (args: readonly string[], agent: string) => Result<CommandRan, string>;
  /** What follows a gesture bound to it as it goes, if the view can; else it runs when the gesture ends. */
  follow?: (args: readonly string[]) => Follower | undefined;
};
const ran = (action: () => void): Result<CommandRan, string> => {
  action();
  return Ok("ran");
};
const workspace = (word: string | undefined): number | "up" | "down" | undefined =>
  word === "up" || word === "down" ? word : Number(word) >= 1 ? Number(word) : undefined;
/** The commands, acting on `desk`. */
export const commandsOf = (desk: CommandDesk): Record<string, Command> => {
  const { layout } = desk;
  const virtual = virtualMonitors(desk.domicile.displays);
  const screenWord = (word: string | undefined) =>
    word === undefined
      ? undefined
      : word === "left" || word === "right" || desk.screens().some(({ name }) => name === word)
        ? word
        : undefined;
  const screenNames = () =>
    desk
      .screens()
      .map(({ name }) => name)
      .join(", ");
  return {
    "focus-screen": {
      usage: "focus-screen left|right|<name>",
      description: "Give the keyboard to another screen, to the window it shows that had it last.",
      run: ([word]) => {
        const target = screenWord(word);
        return target === undefined
          ? Err(`focus-screen takes left, right or one of: ${screenNames()}`)
          : ran(() => layout()?.focusScreen(target));
      },
    },
    "move-to-screen": {
      usage: "move-to-screen left|right|<name>",
      description: "Move the active column to the workspace another screen shows.",
      run: ([word]) => {
        const target = screenWord(word);
        return target === undefined
          ? Err(`move-to-screen takes left, right or one of: ${screenNames()}`)
          : ran(() => layout()?.moveToScreen(target));
      },
    },
    "virtual-monitor": {
      usage: "virtual-monitor add [<width>x<height>]|remove",
      description: "Add a monitor with no connector, 1920x1080 unless given, or remove the newest added.",
      run: async ([verb, size, ...rest]) => {
        if (verb === "remove" && size === undefined) {
          return virtual.remove().map((output) => ({ output: `removed ${output}` }));
        }
        const wanted = parseSize(size);
        if (verb !== "add" || wanted === undefined || rest.length > 0) {
          return Err("virtual-monitor takes add [<width>x<height>] or remove");
        }
        const added = await virtual.add(wanted);
        return added.match({
          Ok: (output): Result<CommandRan, string> => Ok({ output: `added ${output}` }),
          Err: (error) => Err(`could not add a virtual monitor: ${error.message}`),
        });
      },
    },
    workspace: {
      usage: "workspace <number>|up|down|previous",
      description: "Show a workspace. From an agent: open its windows there.",
      run: ([word]) => {
        const target = word === "previous" ? word : workspace(word);
        return target === undefined
          ? Err("workspace takes a number, up, down or previous")
          : ran(() => layout()?.focusWorkspace(target));
      },
      follow: ([word]) => (word === "up" || word === "down" ? layout()?.followWorkspace(word) : undefined),
      forAgent: ([word], agent) => {
        const target = Number(word);
        return Number.isInteger(target) && target >= 1
          ? ran(() => layout()?.chooseAgentWorkspace(agent, target))
          : Err("an agent's workspace takes a number");
      },
    },
    "move-to-workspace": {
      usage: "move-to-workspace <number>|up|down",
      description: "Move the active column to a workspace. Up from the first makes a new first one.",
      run: ([word]) => {
        const target = workspace(word);
        return target === undefined
          ? Err("move-to-workspace takes a number, up or down")
          : ran(() => layout()?.moveToWorkspace(target));
      },
    },
    focus: {
      usage: "focus left|right|up|down",
      description: "Focus the neighbor of the active window.",
      run: ([direction]) =>
        direction === "left" || direction === "right" || direction === "up" || direction === "down"
          ? ran(() => layout()?.move(direction))
          : Err("focus takes left, right, up or down"),
    },
    floating: {
      usage: "floating",
      description: "Float the active window over the strip, or tile it again.",
      run: () => ran(() => layout()?.toggleFloating()),
    },
    maximize: {
      usage: "maximize",
      description: "Maximize the active column, or give it back its width.",
      run: () => ran(() => layout()?.maximize()),
    },
    fullscreen: {
      usage: "fullscreen",
      description: "Fill the screen with the active window, or put it back.",
      run: () => ran(() => layout()?.toggleFullscreen()),
    },
    "cycle-width": {
      usage: "cycle-width",
      description: "Step the active column through the preset widths.",
      run: () => ran(() => layout()?.cycleWidth()),
    },
    center: {
      usage: "center",
      description: "Scroll the active column to the middle of the view.",
      run: () => ran(() => layout()?.center()),
    },
    consume: {
      usage: "consume",
      description: "Take the next column's top window into the active column.",
      run: () => ran(() => layout()?.consume()),
    },
    expel: {
      usage: "expel",
      description: "Move the active window to a column of its own.",
      run: () => ran(() => layout()?.expel()),
    },
    "consume-or-expel": {
      usage: "consume-or-expel left|right",
      description: "niri's consume-or-expel-window-left and -right.",
      run: ([side]) =>
        side === "left" || side === "right"
          ? ran(() => layout()?.consumeOrExpel(side))
          : Err("consume-or-expel takes left or right"),
    },
    "stack-or-unstack": {
      usage: "stack-or-unstack left|right",
      description: "Join the stack beside the active window, or leave its own for a column on that side.",
      run: ([side]) =>
        side === "left" || side === "right"
          ? ran(() => layout()?.stackOrUnstack(side))
          : Err("stack-or-unstack takes left or right"),
    },
    "pull-into-stack": {
      usage: "pull-into-stack",
      description: "Take the next column's top window into the active window's stack.",
      run: () => ran(() => layout()?.pullIntoStack()),
    },
    unstack: {
      usage: "unstack",
      description: "Move the active tab to a cell of its own under its stack.",
      run: () => ran(() => layout()?.unstack()),
    },
    tab: {
      usage: "tab previous|next|<number>",
      description: "Focus a tab of the active window's stack.",
      run: ([which]) =>
        which === "previous" || which === "next"
          ? ran(() => layout()?.focusTab(which))
          : Number(which) >= 1
            ? ran(() => layout()?.focusNthTab(Number(which)))
            : Err("tab takes previous, next or a number"),
    },
    "new-tab": {
      usage: "new-tab",
      description: "Open a blank browser page as a tab of the active window's stack.",
      run: () => ran(() => layout()?.newTab()),
    },
    files: {
      usage: "files [folder]",
      description: "Open a file browser, in the home or in a folder (~ for the home).",
      run: ([folder]) => ran(() => layout()?.openOwn("files", folder ?? "", "Files")),
    },
    theme: {
      usage: "theme [pick|reset|list|<scheme>]",
      description:
        "Print the colour scheme the desk wears. pick chooses one with a live preview, a scheme's name wears it until the shell restarts, reset goes back to the config's, and list prints them all.",
      run: ([word]) => {
        const { theme } = desk;
        switch (word) {
          case undefined:
            return Ok({
              output:
                theme.chosen === undefined ? theme.worn : `${theme.worn} (chosen; the config's is ${theme.configured})`,
            });
          case "pick":
            return ran(desk.pickTheme);
          case "reset":
            return ran(() => (theme.chosen = undefined));
          case "list":
            return Ok({ output: SCHEMES.map(({ slug, variant, name }) => `${slug}\t${variant}\t${name}`).join("\n") });
          default:
            return schemeNamed(word) === undefined
              ? Err(`no scheme named ${word}; theme list prints them`)
              : ran(() => (theme.chosen = word));
        }
      },
    },
    patchbay: {
      usage: "patchbay",
      description: "Open the PipeWire graph: sources, sinks, streams and the links between them.",
      run: () => ran(() => layout()?.openOwn("patchbay", "", "Patchbay")),
    },
    "move-tab": {
      usage: "move-tab previous|next",
      description: "Move the active tab one place in its stack.",
      run: ([side]) =>
        side === "previous" || side === "next"
          ? ran(() => layout()?.moveTab(side))
          : Err("move-tab takes previous or next"),
    },
    overview: {
      usage: "overview [open|close]",
      description: "Open the overview of every window, or close it on the active one.",
      run: ([how]) =>
        how === undefined
          ? ran(() => layout()?.toggleOverview())
          : how === "open" || how === "close"
            ? ran(() => layout()?.setOverview(how === "open"))
            : Err("overview takes open, close or nothing"),
      follow: ([how]) =>
        how === undefined || how === "open" || how === "close"
          ? layout()?.followOverview(how === undefined ? undefined : how === "open")
          : undefined,
    },
    launcher: {
      usage: "launcher",
      description: "Open the launcher of apps, files and addresses, or close it.",
      run: () => ran(desk.toggleLauncher),
    },
    park: {
      usage: "park",
      description: "Take the active window off the strip.",
      run: () => ran(() => layout()?.park()),
    },
    close: {
      usage: "close",
      description: "Ask the active window to close.",
      run: () => ran(() => layout()?.close()),
    },
    unload: {
      usage: "unload",
      description: "Park the active page, and free its memory until it is shown.",
      run: () => ran(() => layout()?.unload()),
    },
    media: {
      usage: "media play-pause|next|previous",
      description: "Play or pause the player the bar shows, or skip a track.",
      run: ([what]) => {
        const media = desk.media();
        return what === "play-pause"
          ? ran(() => media?.playPause())
          : what === "next"
            ? ran(() => media?.next())
            : what === "previous"
              ? ran(() => media?.previous())
              : Err("media takes play-pause, next or previous");
      },
    },
    notifications: {
      usage: "notifications",
      description: "Open the notification history, or close it.",
      run: () => ran(() => desk.panel("notifications")?.toggle()),
    },
    cast: {
      usage: "cast",
      description: "Open the panel that casts to TVs, or close it.",
      run: () => ran(() => desk.panel("cast")?.toggle()),
    },
    downloads: {
      usage: "downloads",
      description: "Open the list of downloads, or close it.",
      run: () => ran(() => desk.panel("downloads")?.toggle()),
    },
    "night-light": {
      usage: "night-light",
      description: "Turn the night light on or off.",
      run: () => ran(() => desk.panel("nightLight")?.toggle()),
    },
    monitor: {
      usage: "monitor",
      description: "Open the system monitor, or close it.",
      run: () => ran(() => desk.panel("monitor")?.toggle()),
    },
    "let-go-ms": {
      usage: "let-go-ms <ms>",
      description: "Set how long a page is out of view before it may be unloaded.",
      run: ([ms]) => {
        const value = Number(ms);
        return Number.isFinite(value) && value >= 0
          ? ran(() => desk.setLetGoAfter(value))
          : Err("let-go-ms takes a number of milliseconds");
      },
    },
    trace: {
      usage: "trace start [<seconds>]|mark <label>|still [<frames>]|stop <file>",
      description:
        "Record every frame the layout draws, with its events, and write it to a file as JSON lines for scripts/trace.py.",
      run: async ([verb, ...rest]) => {
        const trace = desk.trace;
        if (verb === "start") {
          const seconds = rest[0] === undefined ? undefined : Number(rest[0]);
          if (seconds !== undefined && !(seconds > 0)) {
            return Err("trace start takes a number of seconds");
          }
          trace.start(rest.slice(1).join(" "), seconds);
          return Ok({ output: JSON.stringify({ started: true }) });
        }
        if (verb === "mark") {
          trace.mark(rest.join(" "));
          return Ok("ran");
        }
        if (verb === "still") {
          if (!trace.on) {
            return Err("no trace runs");
          }
          const frames = rest[0] === undefined ? undefined : Number(rest[0]);
          return Ok({ output: JSON.stringify({ stillAfterMs: await trace.still(frames) }) });
        }
        if (verb === "stop" && rest.length === 1 && rest[0] !== undefined) {
          const path = rest[0];
          const { text, ...summary } = trace.stop();
          const written = await desk.domicile.files.write(path, text);
          return written.match({
            Ok: (): Result<CommandRan, string> => Ok({ output: JSON.stringify({ path, ...summary }) }),
            Err: (error) => Err(`could not write ${path}: ${error.message}`),
          });
        }
        return Err("trace takes start [<seconds>], mark <label>, still [<frames>] or stop <file>");
      },
    },
    "settle-ms": {
      usage: "settle-ms <ms>",
      description: "Set how long tiles take to ease into a new box.",
      run: ([ms]) => {
        const value = Number(ms);
        return Number.isFinite(value) && value >= 0
          ? ran(() => desk.setSettle(value))
          : Err("settle-ms takes a number of milliseconds");
      },
    },
  };
};

// An agent's command reaches this page once a command is marked `agent`,
// whatever its words: only `forAgent` may run it, never the user's `run`.
export const runWords = async (
  commands: Readonly<Record<string, Command>>,
  [name, ...args]: readonly string[],
  agent: string | undefined,
): Promise<Result<CommandRan, string>> => {
  const command = name === undefined ? undefined : commands[name];
  if (command === undefined) {
    return Err(`unknown command: ${name ?? ""}`);
  }
  if (agent === undefined) {
    return command.run(args);
  }
  return command.forAgent === undefined
    ? Err(`${name} acts on the user's desk, so an agent can't run it`)
    : command.forAgent(args, agent);
};

/** What follows a gesture bound to `words`, if its command can. */
export const followWords = (
  commands: Readonly<Record<string, Command>>,
  [name, ...args]: readonly string[],
): Follower | undefined => (name === undefined ? undefined : commands[name]?.follow?.(args));
