/**
 * The last session, put back and kept: its pages, asleep until each is opened
 * again, its native windows' programs started again, and where every window
 * was. What is open is written back to the session file as it changes.
 */

import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { ClientWindow } from "@domicile-desktop/sdk/desktop/windows";
import { readSession, sessionWriter } from "@domicile-svelte/browser/session-file";
import { after, type Cancel, coalesce, type Coalesced, failed, type Timers } from "@domicile-svelte/svelte";
import { tick, untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

import type { Columns } from "./columns";
import { argvOf, claimed, type Starting } from "./native";
import { type Asleep, parseSession, restored, savedOf, sessionOf, sleeperOf } from "./session";
import { emptyWorkspace, workspaceOf, type Workspaces } from "./workspaces";

/** What the session reads of the windows, and what it asks of them. */
export type SessionHost = {
  pages: () => readonly Page[] | undefined;
  apps: () => readonly ClientWindow[];
  keyOf: (page: Page) => string;
  workspaces: () => Workspaces;
  /** The shown workspace, and its columns. */
  shown: () => number;
  /** The workspace each screen shows. */
  shownOn: () => ReadonlyMap<string, number>;
  columns: () => Columns;
  parked: () => readonly string[];
  active: () => string | undefined;
  overview: () => boolean;
  /** The screen a workspace goes on when nothing says which. */
  firstScreen: () => string;
  /** Whether a page was not open the last time the pages were listed. */
  isNew: (key: string) => boolean;
  /** Puts the last session's workspaces and parked windows in place, showing `show`, and `alsoShown` on their screens. */
  restore: (all: Workspaces, show: number, parked: readonly string[], alsoShown: readonly number[]) => void;
  /** A window's key is now `to`, wherever `from` was. */
  rename: (from: string, to: string) => void;
  focus: (key: string) => void;
  /** A page the session opened again, which takes no keyboard it did not have. */
  quiet: (key: string) => void;
};

/** How long a page asked to open is waited for; one that never opens may be asked for again. */
export const WAKE_LIMIT_MS = 10_000;
// A native window started again holds its place this long.
const START_LIMIT_MS = 30_000;
// A page the focus rests on is opened, not one it passes over.
const REST_MS = 300;
const SAVE_MS = 1000;
// While the layout keeps changing, it is still saved this often.
const SAVE_MOST_MS = 5000;

const processOf = (window: { pid?: number | undefined; pidfdInode?: number | undefined }) =>
  window.pid === undefined ? undefined : `${window.pid}:${window.pidfdInode ?? ""}`;

export class LastSession {
  /** The last session's pages, until each is opened again. */
  asleep = $state.raw<Asleep[]>([]);
  /**
   * The last session's native windows whose programs were started again, each
   * in its place until a window of its app opens, or for a while.
   */
  starting = $state.raw<Starting[]>([]);
  readonly #host: SessionHost;
  readonly #browser: Domicile["browser"];
  readonly #processes: Domicile["processes"];
  // Asked to open, and not listed yet.
  readonly #waking = new Map<string, Cancel>();
  readonly #timers: Timers;
  readonly #write: (text: string) => Promise<void>;
  readonly #saving: Coalesced;
  // Each native window's command line, by process. Read once: a process's
  // command line does not change.
  readonly #argvs = new SvelteMap<string, readonly string[]>();
  // A session that cannot be read is not written over.
  #kept = $state.raw<{ text: string | null }>();
  #resumed = $state(false);
  #claimedApps = new Set<string>();
  // Each open page's id, by its window's key.
  readonly #ids = new Map<string, string>();

  /** Call while a component starts: it follows the windows with effects of its own. */
  constructor(host: SessionHost, { browser, files, processes, session: lock }: Domicile, timers: Timers) {
    this.#host = host;
    this.#timers = timers;
    this.#browser = browser;
    this.#processes = processes;
    readSession(files, lock)
      .then((text) => (this.#kept = { text }))
      .catch(failed("[windows] session"));
    this.#write = sessionWriter(files, lock, failed("[windows] session"));
    this.#saving = coalesce(SAVE_MS, SAVE_MOST_MS, () => void this.#write(this.#saved()));
    $effect(() => () => this.#saving.flush());

    $effect(() => {
      for (const window of host.apps()) {
        const process = processOf(window);
        if (process === undefined || this.#argvs.has(process)) {
          continue;
        }
        this.#argvs.set(process, []);
        void files.read(`/proc/${window.pid}/cmdline`).then((read) =>
          read.match({
            Ok: (bytes) => {
              this.#argvs.set(process, argvOf(bytes));
            },
            Err: failed("[windows] command line of", window.appId),
          }),
        );
      }
    });

    $effect(() => {
      const now = host.apps();
      untrack(() => this.#claim(now));
    });

    $effect(() => {
      const current = host.pages();
      const text = this.#kept?.text;
      if (current === undefined || text === undefined) {
        return;
      }
      untrack(() => this.#resume(current, text));
    });

    $effect(() => {
      const key = host.active();
      if (key !== undefined && !host.overview() && this.isAsleep(key)) {
        return after(REST_MS, () => this.wake(key));
      }
      return undefined;
    });

    $effect(() => {
      void [
        host.pages(),
        this.asleep,
        host.workspaces(),
        host.shown(),
        host.shownOn(),
        host.parked(),
        host.apps(),
        this.#argvs.size,
      ];
      if (this.#resumed) {
        untrack(() => this.#saving.poke());
      }
    });
  }

  /** Writes the session now; settles once it is on disk. A reload loses nothing saved here first. */
  async save(): Promise<void> {
    if (this.#resumed) {
      this.#saving.cancel();
      await this.#write(this.#saved());
    }
  }

  /** Whether the last session is back: before, a window of it may not be listed yet. */
  get resumed(): boolean {
    return this.#resumed;
  }

  /** The id of the page in window `key`, kept across restarts; none for a window that is no page. */
  idOf(key: string): string | undefined {
    const known = this.asleep.find((each) => each.key === key)?.id ?? this.#ids.get(key);
    if (known !== undefined) {
      return known;
    }
    const page = this.#host.pages()?.find((each) => this.#host.keyOf(each) === key);
    if (page === undefined) {
      return undefined;
    }
    const id = crypto.randomUUID();
    this.#ids.set(key, id);
    return id;
  }

  isAsleep(key: string): boolean {
    return this.asleep.some((each) => each.key === key);
  }

  isStarting(key: string): boolean {
    return this.starting.some((each) => each.key === key);
  }

  /** Opens a sleeping page again. */
  wake(key: string) {
    const page = this.asleep.find((each) => each.key === key);
    if (page === undefined || this.#waking.has(key)) {
      return;
    }
    this.#waking.set(
      key,
      this.#timers.after(WAKE_LIMIT_MS, () => this.#waking.delete(key)),
    );
    const { url, profile, isApp, appId } = page;
    if (isApp) {
      this.#browser.openApp(url, { id: appId, profile });
    } else {
      this.#browser.open(url, { profile });
    }
  }

  /** Forgets a sleeping page, opened again or closed. */
  doze(key: string) {
    this.#waking.get(key)?.();
    this.#waking.delete(key);
    this.asleep = this.asleep.filter((each) => each.key !== key);
  }

  stopWaiting(key: string) {
    this.starting = this.starting.filter((each) => each.key !== key);
  }

  // A native window of an app started again takes the place it holds.
  #claim(now: readonly ClientWindow[]) {
    const fresh = now.filter((window) => !this.#claimedApps.has(window.appId));
    this.#claimedApps = new Set(now.map((window) => window.appId));
    for (const window of fresh) {
      const place = claimed(this.starting, window.desktopId);
      if (place !== undefined) {
        this.stopWaiting(place.key);
        this.#host.rename(place.key, window.appId);
      }
    }
  }

  #resume(current: readonly Page[], text: string | null) {
    const host = this.#host;
    if (this.#resumed) {
      for (const page of current) {
        if (host.isNew(host.keyOf(page))) {
          this.#adopt(page);
        }
      }
      return;
    }
    this.#resumed = true;
    const session = parseSession(text);
    if (session === undefined) {
      return;
    }
    const open = current.flatMap((page) => {
      const saved = savedOf(page);
      return saved === undefined ? [] : [{ key: host.keyOf(page), page: saved }];
    });
    const last = restored(
      session,
      open,
      host.apps().map(({ appId, pid, pidfdInode }) => ({ key: appId, pid, pidfdInode })),
    );
    this.starting = last.starting;
    for (const [key, id] of last.ids) {
      this.#ids.set(key, id);
    }
    for (const argv of last.commands) {
      this.#processes.launch(argv);
    }
    this.#timers.after(START_LIMIT_MS, () => {
      this.starting = this.starting.filter((each) => !last.starting.includes(each));
    });
    const placed = new Set(last.workspaces.flat().flatMap((column) => column.windows));
    this.asleep = last.asleep;
    const here = host
      .columns()
      .map((column) => ({ ...column, windows: column.windows.filter((key) => !placed.has(key)) }))
      .filter((column) => column.windows.length > 0);
    const strips = last.workspaces.length === 0 ? [[]] : last.workspaces;
    const at = strips[last.at] === undefined ? 0 : last.at;
    const floating = host.workspaces().flatMap((each) => each.floating);
    const all = strips.map((strip, index) => ({
      ...emptyWorkspace(index + 1, last.screens[index] ?? host.firstScreen()),
      columns: index === at ? [...strip, ...here] : strip,
      floating: index === at ? floating : [],
    }));
    host.restore(
      all,
      workspaceOf(all, host.active()) ?? at + 1,
      last.parked,
      last.shown.map((index) => index + 1),
    );
    // A page has no compositor focus to follow: with none of the windows'
    // own focused, the keyboard goes to the shown workspace's first. Its
    // frame mounts on the next render.
    const first = all[at]?.columns[0]?.windows[0];
    if (host.active() === undefined && first !== undefined) {
      void tick().then(() => {
        if (host.active() === undefined) {
          host.focus(first);
        }
      });
    }
    // An app notifies, so it runs whether or not it is looked at.
    for (const { key, isApp } of this.asleep) {
      if (isApp) {
        this.wake(key);
      }
    }
  }

  // `page`'s window, if it is a sleeping page opened again, takes its place.
  #adopt(page: Page) {
    const saved = savedOf(page);
    const asked = this.asleep.filter(({ key }) => this.#waking.has(key));
    // Any other window at a sleeping page's address is a new one, but an app
    // is the app.
    const apps = this.asleep.filter(({ isApp, appId }) => isApp && appId !== "");
    const sleeper = saved === undefined ? undefined : (sleeperOf(asked, saved) ?? sleeperOf(apps, saved));
    if (sleeper === undefined) {
      return;
    }
    const to = this.#host.keyOf(page);
    const from = sleeper.key;
    if (this.#waking.has(from) && this.#host.active() !== from) {
      this.#host.quiet(to);
    }
    this.#ids.set(to, sleeper.id);
    this.doze(from);
    this.#host.rename(from, to);
  }

  #saved(): string {
    const host = this.#host;
    const open = (host.pages() ?? []).flatMap((page): Asleep[] => {
      const saved = savedOf(page);
      const key = host.keyOf(page);
      const id = saved === undefined ? undefined : this.idOf(key);
      return saved === undefined || id === undefined ? [] : [{ ...saved, key, id }];
    });
    const native = host.apps().map((window) => {
      const process = processOf(window);
      return {
        key: window.appId,
        desktopId: window.desktopId,
        title: window.title,
        pid: window.pid,
        pidfdInode: window.pidfdInode,
        argv: (process === undefined ? undefined : this.#argvs.get(process)) ?? [],
      };
    });
    const workspaces = host.workspaces();
    // By each workspace's own screen: shownOn also keeps screens that are gone.
    const shownOn = host.shownOn();
    const strips = {
      workspaces: workspaces.map((each) => each.columns),
      at: workspaces.findIndex(({ id }) => id === host.shown()),
      screens: workspaces.map((each) => each.screen),
      shown: workspaces.flatMap(({ id, screen }, index) => (shownOn.get(screen) === id ? [index] : [])),
    };
    return JSON.stringify(sessionOf([...open, ...this.asleep], native, strips, host.parked()));
  }
}
