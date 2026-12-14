/**
 * The window manager a shell acts on: one handle, made before any layout
 * mounts, that the shell's keys, commands, bar and panels hold. The layout
 * (Scrolling) attaches itself to the handle in context while it is mounted.
 *
 * Asked while no layout is mounted, an action does nothing and logs which it
 * was, and a question answers as an empty desk: no windows, no overview.
 */

import { getContext, setContext } from "svelte";
import { createSubscriber } from "svelte/reactivity";

import type { Direction } from "./columns";
import type { Follower } from "./follow";

/** A window as a switcher lists it. */
export type Listed = {
  key: string;
  title: string;
  /** The desktop file ID; an app window's app id; "browser" for another browser window. */
  app: string;
  parked: boolean;
  /** A private browser window: its title is not for agents. */
  private: boolean;
};

/** A workspace by its number from 1, the one above or below, or the one shown before. */
export type WorkspaceTarget = number | "up" | "down" | "previous";

/** A workspace as the bar lists it. */
export type ListedWorkspace = { id: number; shown: boolean; empty: boolean };

/** What a mounted layout does; Scrolling.svelte documents each. */
export type WindowLayout = {
  openOwn: (kind: string, start?: string, title?: string) => void;
  reopenClosed: () => void;
  refocus: () => void;
  move: (direction: Direction) => void;
  focusScreen: (target: string) => void;
  moveToScreen: (target: string) => void;
  focusedScreen: () => string;
  coveredScreen: () => string | undefined;
  listWorkspaces: (screen?: string) => ListedWorkspace[];
  focusWorkspace: (target: WorkspaceTarget, screen?: string) => void;
  followWorkspace: (toward: "up" | "down") => Follower | undefined;
  chooseAgentWorkspace: (agent: string, target: number) => void;
  moveToWorkspace: (target: WorkspaceTarget) => void;
  go: (direction: Direction) => void;
  carry: (direction: Direction) => void;
  join: (direction: Direction) => void;
  moveWindowOrToWorkspace: (direction: "up" | "down") => void;
  close: () => void;
  closeWindow: (key: string) => void;
  moveToEdge: (end: "first" | "last") => void;
  consumeOrExpel: (side: "left" | "right") => void;
  consume: () => void;
  expel: () => void;
  moveColumn: (to: "left" | "right" | "first" | "last") => void;
  moveWindow: (direction: "up" | "down") => void;
  stackOrUnstack: (side: "left" | "right") => void;
  pullIntoStack: () => void;
  unstack: () => void;
  focusTab: (side: "previous" | "next") => void;
  focusNthTab: (n: number) => void;
  newTab: (key?: string) => void;
  moveTab: (side: "previous" | "next") => void;
  maximize: () => void;
  toggleFullscreen: () => void;
  cycleWidth: () => void;
  center: () => void;
  park: () => void;
  unload: (key?: string) => void;
  show: (key: string) => void;
  listing: () => Listed[];
  recent: () => Listed[];
  previewOf: (key: string) => Promise<string | undefined> | undefined;
  toggleFloating: () => void;
  toggleOverview: () => void;
  isOverview: () => boolean;
  setOverview: (open: boolean) => void;
  followOverview: (open?: boolean) => Follower | undefined;
  /** Writes the session now; settles once it is on disk. */
  saveSession: () => Promise<void>;
  /** Runs `step` in its turn among the actions, so it reads the state the actions before it leave. */
  inTurn: (step: () => void) => void;
};

/** The handle: every call goes to the layout mounted now. */
export class WindowManager {
  #layout: WindowLayout | undefined;
  #changed: () => void = () => undefined;
  readonly #subscribe = createSubscriber((update) => {
    this.#changed = update;
    return () => {
      this.#changed = () => undefined;
    };
  });
  readonly #log: (message: string) => void;

  constructor(log: (message: string) => void = (message) => console.warn("[windows]", message)) {
    this.#log = log;
  }

  /** Serve `layout` until the returned function is called. One layout at a time. */
  attach(layout: WindowLayout): () => void {
    if (this.#layout !== undefined) {
      throw new Error("a second layout attached to one window manager");
    }
    this.#layout = layout;
    this.#changed();
    return () => {
      if (this.#layout === layout) {
        this.#layout = undefined;
        this.#changed();
      }
    };
  }

  /** Whether a layout is mounted. */
  get mounted(): boolean {
    return this.#current() !== undefined;
  }

  #current(): WindowLayout | undefined {
    this.#subscribe();
    return this.#layout;
  }

  #act(name: keyof WindowLayout, run: (layout: WindowLayout) => void): void {
    const layout = this.#current();
    if (layout === undefined) {
      this.#log(`${name}: no layout is mounted`);
      return;
    }
    run(layout);
  }

  #ask<T>(empty: T, run: (layout: WindowLayout) => T): T {
    const layout = this.#current();
    return layout === undefined ? empty : run(layout);
  }

  openOwn = (kind: string, start = "", title = kind) => this.#act("openOwn", (l) => l.openOwn(kind, start, title));
  reopenClosed = () => this.#act("reopenClosed", (l) => l.reopenClosed());
  refocus = () => this.#act("refocus", (l) => l.refocus());
  move = (direction: Direction) => this.#act("move", (l) => l.move(direction));
  focusScreen = (target: string) => this.#act("focusScreen", (l) => l.focusScreen(target));
  moveToScreen = (target: string) => this.#act("moveToScreen", (l) => l.moveToScreen(target));
  focusedScreen = (): string | undefined => this.#ask(undefined, (l) => l.focusedScreen());
  coveredScreen = (): string | undefined => this.#ask(undefined, (l) => l.coveredScreen());
  listWorkspaces = (screen?: string): ListedWorkspace[] => this.#ask([], (l) => l.listWorkspaces(screen));
  focusWorkspace = (target: WorkspaceTarget, screen?: string) =>
    this.#act("focusWorkspace", (l) => l.focusWorkspace(target, screen));
  followWorkspace = (toward: "up" | "down"): Follower | undefined =>
    this.#ask(undefined, (l) => l.followWorkspace(toward));
  chooseAgentWorkspace = (agent: string, target: number) =>
    this.#act("chooseAgentWorkspace", (l) => l.chooseAgentWorkspace(agent, target));
  moveToWorkspace = (target: WorkspaceTarget) => this.#act("moveToWorkspace", (l) => l.moveToWorkspace(target));
  go = (direction: Direction) => this.#act("go", (l) => l.go(direction));
  carry = (direction: Direction) => this.#act("carry", (l) => l.carry(direction));
  join = (direction: Direction) => this.#act("join", (l) => l.join(direction));
  moveWindowOrToWorkspace = (direction: "up" | "down") =>
    this.#act("moveWindowOrToWorkspace", (l) => l.moveWindowOrToWorkspace(direction));
  close = () => this.#act("close", (l) => l.close());
  closeWindow = (key: string) => this.#act("closeWindow", (l) => l.closeWindow(key));
  moveToEdge = (end: "first" | "last") => this.#act("moveToEdge", (l) => l.moveToEdge(end));
  consumeOrExpel = (side: "left" | "right") => this.#act("consumeOrExpel", (l) => l.consumeOrExpel(side));
  consume = () => this.#act("consume", (l) => l.consume());
  expel = () => this.#act("expel", (l) => l.expel());
  moveColumn = (to: "left" | "right" | "first" | "last") => this.#act("moveColumn", (l) => l.moveColumn(to));
  moveWindow = (direction: "up" | "down") => this.#act("moveWindow", (l) => l.moveWindow(direction));
  stackOrUnstack = (side: "left" | "right") => this.#act("stackOrUnstack", (l) => l.stackOrUnstack(side));
  pullIntoStack = () => this.#act("pullIntoStack", (l) => l.pullIntoStack());
  unstack = () => this.#act("unstack", (l) => l.unstack());
  focusTab = (side: "previous" | "next") => this.#act("focusTab", (l) => l.focusTab(side));
  focusNthTab = (n: number) => this.#act("focusNthTab", (l) => l.focusNthTab(n));
  newTab = (key?: string) => this.#act("newTab", (l) => l.newTab(key));
  moveTab = (side: "previous" | "next") => this.#act("moveTab", (l) => l.moveTab(side));
  maximize = () => this.#act("maximize", (l) => l.maximize());
  toggleFullscreen = () => this.#act("toggleFullscreen", (l) => l.toggleFullscreen());
  cycleWidth = () => this.#act("cycleWidth", (l) => l.cycleWidth());
  center = () => this.#act("center", (l) => l.center());
  park = () => this.#act("park", (l) => l.park());
  unload = (key?: string) => this.#act("unload", (l) => l.unload(key));
  show = (key: string) => this.#act("show", (l) => l.show(key));
  listing = (): Listed[] => this.#ask([], (l) => l.listing());
  recent = (): Listed[] => this.#ask([], (l) => l.recent());
  previewOf = (key: string): Promise<string | undefined> | undefined => this.#ask(undefined, (l) => l.previewOf(key));
  toggleFloating = () => this.#act("toggleFloating", (l) => l.toggleFloating());
  toggleOverview = () => this.#act("toggleOverview", (l) => l.toggleOverview());
  isOverview = (): boolean => this.#ask(false, (l) => l.isOverview());
  setOverview = (open: boolean) => this.#act("setOverview", (l) => l.setOverview(open));
  followOverview = (open?: boolean): Follower | undefined => this.#ask(undefined, (l) => l.followOverview(open));
  saveSession = (): Promise<void> => this.#ask(Promise.resolve(), (l) => l.saveSession());
  /** With no layout mounted, `step` has no actions to wait behind and runs now. */
  inTurn = (step: () => void) => {
    const layout = this.#current();
    if (layout === undefined) {
      step();
    } else {
      layout.inTurn(step);
    }
  };
}

const KEY = Symbol("window manager");

/** Make the shell's window manager, for its layout and everything under it. */
export const provideWindowManager = (manager = new WindowManager()): WindowManager => setContext(KEY, manager);

/** The window manager a shell provided; a component outside one is a bug. */
export const useWindowManager = (): WindowManager => {
  const manager = getContext<WindowManager | undefined>(KEY);
  if (manager === undefined) {
    throw new Error("useWindowManager outside a shell that provides one");
  }
  return manager;
};
