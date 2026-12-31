/**
 * What every layout keeps of the windows, whatever its policy: the desktop's
 * client windows and pages by key, the windows the shell draws itself, the
 * keyboard handoffs a layout owes carried out, closing, listing and pictures.
 * A layout decides where each window goes and which has the keyboard.
 */

import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { PreviewedWindow } from "@domicile-desktop/sdk/previewed-window";
import { BrowsingHistory, provideHistory } from "@domicile-svelte/browser";
import { type OpenPage, recordable, sightings } from "@domicile-svelte/browser/visits";
import { failed, Latest, type Timers, watch } from "@domicile-svelte/svelte";
import { tick, untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

import { type Frame, focusStep } from "./focus-step";
import type { Open, Origin, Owed, PageFacts } from "./layout";
import { WAKE_LIMIT_MS } from "./last-session.svelte";
import type { Listed } from "./manager";
import type { Starting } from "./native";
import type { Asleep } from "./session";

/** A window the shell draws itself, such as a file browser: `kind` says which, `start` where it opens. */
export type OwnWindow = { key: string; kind: string; start: string; title: string };

/** The last session's windows the shell draws until each opens again (LastSession). */
export type Sleepers = {
  readonly asleep: readonly Asleep[];
  readonly starting: readonly Starting[];
  isStarting: (key: string) => boolean;
  doze: (key: string) => void;
  stopWaiting: (key: string) => void;
};

/** What the host asks of the layout that owns it. */
export type HostLayout = {
  sleepers: () => Sleepers;
  overview: () => boolean;
  /** The overview takes the keyboard. */
  focusOverview: () => void;
  /** Whether a page's view draws now (Presence). */
  isDrawn: (page: Page) => boolean;
  /** A tab asked for with `open` never came. */
  askLapsed: (ask: number) => void;
};

/** What a layout is told of the open windows; `isFloat` sorts them. */
export type Facts = {
  open: Open;
  origins: ReadonlyMap<string, Origin>;
  pages: readonly PageFacts[] | undefined;
  echoes: (key: string) => boolean;
};

/** A page's frame, as BrowserWindow binds it. */
type PageFrame = { focus: () => void; goTo: (url: string) => void };

/** The key of a browser window; a native window's is its appId. */
export const keyOf = (page: Page): string => `browser:${page.id}`;

const openPageOf = (page: Page): OpenPage => ({
  key: keyOf(page),
  url: page.url,
  profile: page.profile,
  isPrivate: page.isPrivate,
});

// Longer than the engine takes to hear that no view shows a page.
const HIDDEN_MS = 1000;

export class WindowHost {
  readonly #domicile: Domicile;
  readonly #timers: Timers;
  readonly #layout: HostLayout;
  readonly #list: { readonly current: Domicile["windows"]["list"] };
  readonly #focused: { readonly current: Domicile["windows"]["focused"] };
  readonly #listed: { readonly current: Domicile["browser"]["windows"] };
  // Each focus the layout owes takes a turn; one put off to the next render
  // gives up if a newer one came meanwhile.
  readonly #focusTurns = new Latest();
  #ownOpened = 0;

  /** The shell's windows, oldest first. */
  own = $state.raw<OwnWindow[]>([]);
  // Each page's frame, by key: bookkeeping no template reads, so a plain record.
  readonly #frames: Record<string, PageFrame | null> = {};
  readonly favicons = new SvelteMap<string, string>();

  // An Electron app's hidden window is as good as closed until it is shown.
  readonly pages: readonly Page[] | undefined;
  /** Every client window and its popups. */
  readonly list: Domicile["windows"]["list"];
  /** The client windows, without menus and tooltips: those have a parent, and are drawn over it. */
  readonly apps: Domicile["windows"]["list"];
  /** The window the desktop says has the keyboard. */
  readonly focused: string | undefined;
  /** What the address bar may switch to: pages, not apps. */
  readonly openPages: readonly OpenPage[];

  constructor(domicile: Domicile, timers: Timers, layout: HostLayout) {
    this.#domicile = domicile;
    this.#timers = timers;
    this.#layout = layout;
    const { browser, files, session: lock, windows } = domicile;
    this.#list = watch(windows, "change", () => windows.list);
    this.#focused = watch(windows, "focuschange", () => windows.focused);
    this.#listed = watch(browser, "change", () => browser.windows);
    this.pages = $derived(this.#listed.current?.filter((page) => !page.isHidden));
    this.list = $derived(this.#list.current);
    this.apps = $derived(this.list.filter((window) => window.parent === undefined));
    this.focused = $derived(this.#focused.current);
    this.openPages = $derived((this.pages ?? []).filter((page) => !page.isApp).map(openPageOf));

    // Every address a browser window reaches, links followed in its page too,
    // for the address bar to suggest.
    const browsing = provideHistory(new BrowsingHistory(files, lock, timers));
    let sighted: { id: string; url: string; title: string; isPrivate: boolean; isApp: boolean }[] | undefined;
    $effect(() => {
      const now = this.#listed.current?.map(({ id, url, title, isPrivate, isApp }) => ({
        id,
        url,
        title,
        isPrivate,
        isApp,
      }));
      if (now === undefined) {
        return;
      }
      untrack(() => {
        for (const { url, title, counted } of sightings(sighted, now)) {
          browsing.record(url, title, counted);
        }
        sighted = now;
      });
    });
  }

  readonly keyOf = keyOf;
  readonly openPageOf = openPageOf;
  readonly pageOf = (key: string): Page | undefined => (this.pages ?? []).find((page) => keyOf(page) === key);
  /** Whether `key` is a private page's: what shows its title is marked for agents never to see. */
  readonly isPrivateKey = (key: string): boolean => this.pageOf(key)?.isPrivate === true;
  /** Whether a browser window asked for a size: an extension's popup window, a page's sized window.open. */
  readonly asksSize = (page: Page): boolean => page.width > 0 || page.height > 0;
  /** Every client window's and page's key. */
  readonly clientKeys = (): Set<string> =>
    new Set([...this.apps.map((window) => window.appId), ...(this.pages ?? []).map(keyOf)]);

  /** A page's frame, for `bind:this`; null once it unmounts. */
  readonly frameOf = (key: string): PageFrame | null | undefined => this.#frames[key];
  readonly setFrame = (key: string, frame: PageFrame | null) => {
    this.#frames[key] = frame;
  };

  /** Send `key`'s page to `url`, once it shows; false where it has none: a native window, or a page asleep. */
  readonly goTo = (key: string, url: string): boolean => {
    const frame = this.#frames[key];
    if (this.pageOf(key) === undefined || frame === undefined || frame === null) {
      return false;
    }
    frame.goTo(url);
    return true;
  };

  readonly isOwn = (key: string): boolean => this.own.some((each) => each.key === key);
  readonly isShellDrawn = (key: string): boolean => {
    const sleepers = this.#layout.sleepers();
    return sleepers.asleep.some((each) => each.key === key) || sleepers.isStarting(key) || this.isOwn(key);
  };
  readonly exists = (key: string): boolean =>
    this.apps.some((window) => window.appId === key) || this.pageOf(key) !== undefined || this.isShellDrawn(key);

  /** Add a window the shell draws, of `kind`, at `start`; its key, for the layout to place. */
  readonly addOwn = (kind: string, start: string, title: string): string => {
    this.#ownOpened += 1;
    const key = `own:${kind}:${this.#ownOpened}`;
    this.own = [...this.own, { key, kind, start, title }];
    return key;
  };
  readonly retitleOwn = (key: string, title: string) => {
    if (this.own.some((each) => each.key === key && each.title !== title)) {
      this.own = this.own.map((each) => (each.key === key ? { ...each, title } : each));
    }
  };

  /** What a layout is told of the open windows; `isFloat` says which float. */
  readonly facts = (isFloat: (key: string) => boolean): Facts => {
    const pages = this.pages;
    const sleepers = this.#layout.sleepers();
    const origins = new Map<string, Origin>([
      ...(pages ?? []).map((page): [string, Origin] => [
        keyOf(page),
        {
          ...(page.opener === undefined ? {} : { opener: `browser:${page.opener}` }),
          ...(page.agent === undefined ? {} : { agent: page.agent }),
        },
      ]),
      ...this.apps.map((window): [string, Origin] => [
        window.appId,
        {
          ...(window.transientFor === undefined ? {} : { parent: window.transientFor }),
          ...(window.heldBy === undefined ? {} : { agent: window.heldBy }),
        },
      ]),
    ]);
    const natives = new Set(this.apps.map((window) => window.appId));
    return {
      open: {
        tiled: [
          ...this.apps.map((window) => window.appId).filter((key) => !isFloat(key)),
          ...(pages ?? []).map(keyOf).filter((key) => !isFloat(key)),
          ...sleepers.asleep.map(({ key }) => key),
          ...sleepers.starting.map(({ key }) => key),
          ...this.own.map(({ key }) => key),
        ],
        floating: [...(pages ?? []).map(keyOf), ...this.apps.map((window) => window.appId)].filter(isFloat),
      },
      origins,
      pages: pages?.map((page) => ({
        key: keyOf(page),
        url: page.url,
        profile: page.profile,
        kept: !page.isPrivate && !page.isApp && recordable(page.url),
      })),
      echoes: (key) => natives.has(key),
    };
  };

  // While a page has the keyboard, keys never reach the shell's document, so
  // a native window cannot get them: the page must let go first.
  readonly #releasePage = () => {
    const page = document.activeElement;
    if (page instanceof HTMLElement && page.closest(".browser") !== null) {
      page.blur();
    }
  };

  readonly #readiness = (key: string): Frame | undefined => {
    const page = this.pageOf(key);
    if (page === undefined) {
      return undefined;
    }
    // A page that closed before its frame mounted, as a popup can, has none.
    const frame = this.#frames[key];
    if (frame === undefined || frame === null) {
      return "gone";
    }
    return this.#layout.isDrawn(page) ? "now" : "later";
  };

  /** Carry out one thing a layout owes the desktop. */
  readonly perform = (owed: Owed) => {
    const { browser, windows } = this.#domicile;
    if (owed.kind === "open") {
      browser.open(owed.url, owed.profile === undefined ? {} : { profile: owed.profile });
      const ask = owed.ask;
      if (ask !== undefined) {
        this.#timers.after(WAKE_LIMIT_MS, () => this.#layout.askLapsed(ask));
      }
      return;
    }
    const current = this.#focusTurns.take();
    const step = focusStep(owed, {
      overview: this.#layout.overview(),
      shellDrawn: this.isShellDrawn,
      frameOf: this.#readiness,
    });
    switch (step.kind) {
      case "overview":
        windows.focusShell();
        this.#layout.focusOverview();
        return;
      case "release":
        this.#releasePage();
        return;
      case "shell":
        this.#releasePage();
        windows.focusShell();
        return;
      case "native":
        this.#releasePage();
        windows.focus(step.key);
        return;
      case "page": {
        windows.focusShell();
        const frame = this.#frames[step.key];
        if (step.frame === "now") {
          frame?.focus();
        } else if (step.frame === "later") {
          // Its page is drawn on the next render.
          void tick().then(() => current() && frame?.focus());
        }
        return;
      }
    }
  };

  /** A page's view took the keyboard: the shell's document holds it for the page. */
  readonly pageFocused = () => this.#domicile.windows.focusShell();

  /** Close the window `key`, whatever draws it. */
  readonly close = (key: string) => {
    const page = this.pageOf(key);
    const sleepers = this.#layout.sleepers();
    if (page !== undefined) {
      this.#domicile.browser.close(page.id);
    } else if (sleepers.asleep.some((each) => each.key === key)) {
      sleepers.doze(key);
    } else if (sleepers.isStarting(key)) {
      sleepers.stopWaiting(key);
    } else if (this.isOwn(key)) {
      this.own = this.own.filter((each) => each.key !== key);
    } else if (this.exists(key)) {
      this.#domicile.windows.close(key);
    }
  };

  /** Free `key`'s page's memory once no view shows it, if `stillHidden` says so then. */
  readonly discardLater = (key: string, stillHidden: () => boolean) => {
    const page = this.pageOf(key);
    if (page === undefined) {
      return;
    }
    this.#timers.after(HIDDEN_MS, () => {
      if (stillHidden()) {
        this.#domicile.browser.discard(page.id);
      }
    });
  };

  /** Every open window, in no order, for a layout to mark parked and sort. */
  readonly entries = (): Omit<Listed, "parked">[] => {
    const native = this.apps.map((window) => ({
      key: window.appId,
      title: window.title,
      app: window.desktopId,
      private: false,
    }));
    const browsers = (this.pages ?? []).map((page) => ({
      key: keyOf(page),
      title: page.title || page.url,
      // An app window's id is its desktop entry's, as croshome writes them;
      // an app module's window has none, and is no browser either.
      app: page.isApp ? page.appId : "browser",
      url: page.url,
      private: page.isPrivate,
    }));
    // The session keeps no private page, so none sleeps.
    const sleeping = this.#layout.sleepers().asleep.map(({ key, title, url, isApp, appId }) => ({
      key,
      title: title || url,
      app: isApp ? appId : "browser",
      url,
      private: false,
    }));
    const drawn = this.own.map(({ key, kind, title }) => ({ key, title, app: kind, private: false }));
    return [...native, ...browsers, ...sleeping, ...drawn];
  };

  /** A picture of a window the desktop draws; none of one the shell draws. */
  readonly previewOf = (key: string): Promise<string | undefined> | undefined => {
    if (this.isShellDrawn(key)) {
      return undefined;
    }
    const page = this.pageOf(key);
    return this.#domicile.capture
      .preview(page === undefined ? PreviewedWindow.App(key) : PreviewedWindow.Browser(page.id))
      .then((taken) =>
        taken.match({
          Ok: (still): string | undefined => still,
          Err: failed("[windows] no still of", key),
        }),
      );
  };

  /** A window's title and icon, for a tab strip or the overview. */
  readonly tabOf = (
    key: string,
    iconOf: (app: string) => string | undefined,
  ): { title: string; icon: string | undefined } => {
    const page = this.pageOf(key);
    if (page !== undefined) {
      const app = page.isApp && page.appId !== "" ? page.appId : "browser";
      return { title: page.title || page.url, icon: this.favicons.get(key) || iconOf(app) };
    }
    const native = this.apps.find((window) => window.appId === key);
    if (native !== undefined) {
      return { title: native.title, icon: iconOf(native.desktopId) };
    }
    const sleepers = this.#layout.sleepers();
    const sleeping = sleepers.asleep.find((each) => each.key === key);
    if (sleeping !== undefined) {
      return { title: sleeping.title || sleeping.url, icon: iconOf(sleeping.isApp ? sleeping.appId : "browser") };
    }
    const drawn = this.own.find((each) => each.key === key);
    if (drawn !== undefined) {
      return { title: drawn.title, icon: iconOf(drawn.kind) };
    }
    const waiting = sleepers.starting.find((each) => each.key === key);
    return { title: waiting?.title ?? key, icon: waiting === undefined ? undefined : iconOf(waiting.desktopId) };
  };
}
