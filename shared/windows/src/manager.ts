/**
 * The window manager a shell acts on: one handle, made before any layout
 * mounts, that the shell's keys, commands, bar and panels hold. The layout
 * (Scrolling or Single) attaches itself to the handle in context while it is mounted.
 *
 * Asked while no layout is mounted, an action does nothing and logs which it
 * was, and a question answers as an empty desk: no windows, no overview.
 */

import { optionalContext } from "@domicile-svelte/svelte";
import { createSubscriber } from "svelte/reactivity";

import type { Direction } from "./columns";
import type { Follower } from "./follow";

/** A window as a switcher lists it. */
export type Listed = {
  key: string;
  title: string;
  /** The desktop file ID; an app window's app id; "browser" for another browser window. */
  app: string;
  /** A page's address; none for a window with no page. An app module's window has no `app`: its origin tells which it is. */
  url?: string;
  parked: boolean;
  /** A private browser window: its title is not for agents. */
  private: boolean;
};

/** A workspace by its number from 1, the one above or below, or the one shown before. */
export type WorkspaceTarget = number | "up" | "down" | "previous";

/** A workspace as the bar lists it. */
export type ListedWorkspace = { id: number; shown: boolean; empty: boolean };

/** What every layout does: Scrolling.svelte and Single.svelte document each. */
export type CoreLayout = {
  openOwn: (kind: string, start?: string, title?: string) => void;
  refocus: () => void;
  move: (direction: Direction) => void;
  close: () => void;
  closeWindow: (key: string) => void;
  toggleFullscreen: () => void;
  unload: (key?: string) => void;
  show: (key: string) => void;
  /** The window the layout shows first: the one a single-app layout shows, the strip's active one. */
  shownWindow: () => string | undefined;
  listing: () => Listed[];
  recent: () => Listed[];
  previewOf: (key: string) => Promise<string | undefined> | undefined;
  /** Sends a window's page to an address, once it shows; false where the window has no page to send. */
  goTo: (key: string, url: string) => boolean;
  /** Writes the session now; settles once it is on disk. */
  saveSession: () => Promise<void>;
  /** Runs `step` in its turn among the actions, so it reads the state the actions before it leave. */
  inTurn: (step: () => void) => void;
};

/** What a layout of workspaces and strips does besides: Scrolling.svelte. */
export type StripLayout = {
  reopenClosed: () => void;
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
  cycleWidth: () => void;
  center: () => void;
  park: () => void;
  toggleFloating: () => void;
  toggleOverview: () => void;
  isOverview: () => boolean;
  setOverview: (open: boolean) => void;
  followOverview: (open?: boolean) => Follower | undefined;
};

/** A mounted layout. One without the strip's part logs each of its actions as not supported, and answers its questions as an empty desk. */
export type WindowLayout = CoreLayout & Partial<StripLayout>;

const offers = <K extends keyof StripLayout>(
  layout: WindowLayout,
  name: K,
): layout is WindowLayout & Pick<StripLayout, K> => layout[name] !== undefined;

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

  #strip<K extends keyof StripLayout>(name: K, run: (layout: Pick<StripLayout, K>) => void): void {
    this.#act(name, (layout) => {
      if (offers(layout, name)) {
        run(layout);
      } else {
        this.#log(`${name}: not supported by this layout`);
      }
    });
  }

  #stripAsk<K extends keyof StripLayout, T>(name: K, empty: T, run: (layout: Pick<StripLayout, K>) => T): T {
    return this.#ask(empty, (layout) => (offers(layout, name) ? run(layout) : empty));
  }

  openOwn = (kind: string, start = "", title = kind) => this.#act("openOwn", (l) => l.openOwn(kind, start, title));
  reopenClosed = () => this.#strip("reopenClosed", (l) => l.reopenClosed());
  refocus = () => this.#act("refocus", (l) => l.refocus());
  move = (direction: Direction) => this.#act("move", (l) => l.move(direction));
  focusScreen = (target: string) => this.#strip("focusScreen", (l) => l.focusScreen(target));
  moveToScreen = (target: string) => this.#strip("moveToScreen", (l) => l.moveToScreen(target));
  focusedScreen = (): string | undefined => this.#stripAsk("focusedScreen", undefined, (l) => l.focusedScreen());
  coveredScreen = (): string | undefined => this.#stripAsk("coveredScreen", undefined, (l) => l.coveredScreen());
  listWorkspaces = (screen?: string): ListedWorkspace[] =>
    this.#stripAsk("listWorkspaces", [], (l) => l.listWorkspaces(screen));
  focusWorkspace = (target: WorkspaceTarget, screen?: string) =>
    this.#strip("focusWorkspace", (l) => l.focusWorkspace(target, screen));
  followWorkspace = (toward: "up" | "down"): Follower | undefined =>
    this.#stripAsk("followWorkspace", undefined, (l) => l.followWorkspace(toward));
  chooseAgentWorkspace = (agent: string, target: number) =>
    this.#strip("chooseAgentWorkspace", (l) => l.chooseAgentWorkspace(agent, target));
  moveToWorkspace = (target: WorkspaceTarget) => this.#strip("moveToWorkspace", (l) => l.moveToWorkspace(target));
  go = (direction: Direction) => this.#strip("go", (l) => l.go(direction));
  carry = (direction: Direction) => this.#strip("carry", (l) => l.carry(direction));
  join = (direction: Direction) => this.#strip("join", (l) => l.join(direction));
  moveWindowOrToWorkspace = (direction: "up" | "down") =>
    this.#strip("moveWindowOrToWorkspace", (l) => l.moveWindowOrToWorkspace(direction));
  close = () => this.#act("close", (l) => l.close());
  closeWindow = (key: string) => this.#act("closeWindow", (l) => l.closeWindow(key));
  moveToEdge = (end: "first" | "last") => this.#strip("moveToEdge", (l) => l.moveToEdge(end));
  consumeOrExpel = (side: "left" | "right") => this.#strip("consumeOrExpel", (l) => l.consumeOrExpel(side));
  consume = () => this.#strip("consume", (l) => l.consume());
  expel = () => this.#strip("expel", (l) => l.expel());
  moveColumn = (to: "left" | "right" | "first" | "last") => this.#strip("moveColumn", (l) => l.moveColumn(to));
  moveWindow = (direction: "up" | "down") => this.#strip("moveWindow", (l) => l.moveWindow(direction));
  stackOrUnstack = (side: "left" | "right") => this.#strip("stackOrUnstack", (l) => l.stackOrUnstack(side));
  pullIntoStack = () => this.#strip("pullIntoStack", (l) => l.pullIntoStack());
  unstack = () => this.#strip("unstack", (l) => l.unstack());
  focusTab = (side: "previous" | "next") => this.#strip("focusTab", (l) => l.focusTab(side));
  focusNthTab = (n: number) => this.#strip("focusNthTab", (l) => l.focusNthTab(n));
  newTab = (key?: string) => this.#strip("newTab", (l) => l.newTab(key));
  moveTab = (side: "previous" | "next") => this.#strip("moveTab", (l) => l.moveTab(side));
  maximize = () => this.#strip("maximize", (l) => l.maximize());
  toggleFullscreen = () => this.#act("toggleFullscreen", (l) => l.toggleFullscreen());
  cycleWidth = () => this.#strip("cycleWidth", (l) => l.cycleWidth());
  center = () => this.#strip("center", (l) => l.center());
  park = () => this.#strip("park", (l) => l.park());
  unload = (key?: string) => this.#act("unload", (l) => l.unload(key));
  show = (key: string) => this.#act("show", (l) => l.show(key));
  shownWindow = (): string | undefined => this.#ask(undefined, (l) => l.shownWindow());
  listing = (): Listed[] => this.#ask([], (l) => l.listing());
  recent = (): Listed[] => this.#ask([], (l) => l.recent());
  previewOf = (key: string): Promise<string | undefined> | undefined => this.#ask(undefined, (l) => l.previewOf(key));
  goTo = (key: string, url: string): boolean => this.#ask(false, (l) => l.goTo(key, url));
  toggleFloating = () => this.#strip("toggleFloating", (l) => l.toggleFloating());
  toggleOverview = () => this.#strip("toggleOverview", (l) => l.toggleOverview());
  isOverview = (): boolean => this.#stripAsk("isOverview", false, (l) => l.isOverview());
  setOverview = (open: boolean) => this.#strip("setOverview", (l) => l.setOverview(open));
  followOverview = (open?: boolean): Follower | undefined =>
    this.#stripAsk("followOverview", undefined, (l) => l.followOverview(open));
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

const context = optionalContext<WindowManager>();

/** Make the shell's window manager, for its layout and everything under it. */
export const provideWindowManager = (manager = new WindowManager()): WindowManager => context.provide(manager);

/** The window manager a shell provided; a component outside one is a bug. */
export const useWindowManager = (): WindowManager => {
  const manager = context.use();
  if (manager === undefined) {
    throw new Error("useWindowManager outside a shell that provides one");
  }
  return manager;
};
