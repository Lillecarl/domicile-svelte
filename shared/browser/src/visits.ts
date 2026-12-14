/**
 * The browsing history the address bar suggests from: one entry per address,
 * ranked by how often and how lately it was visited, as Firefox's frecency
 * does. Pure functions.
 */

export type Visit = {
  readonly url: string;
  readonly title: string;
  readonly count: number;
  /** When it was last visited, in milliseconds since the epoch. */
  readonly last: number;
};

export type Visits = readonly Visit[];

/** The most addresses kept; the least worth go first. */
export const MOST_KEPT = 5000;

const DAY = 24 * 60 * 60 * 1000;

/** Whether an address goes in the history: a web page, not an extension's or a blank one. */
export const recordable = (url: string): boolean => /^https?:\/\//i.test(url);

/** A page as the desktop lists it. */
export type Listed = {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly isPrivate: boolean;
  readonly isApp: boolean;
};

/**
 * What a new listing of the pages adds to the history: a new address is a
 * visit, a new title for it is not. Pages in the first listing were there
 * before this shell and were counted then. Not a private page's, nor an app's.
 */
export const sightings = (
  before: readonly Listed[] | undefined,
  now: readonly Listed[],
): { url: string; title: string; counted: boolean }[] =>
  now.flatMap((page) => {
    const was = before?.find((each) => each.id === page.id);
    if (
      page.isPrivate ||
      page.isApp ||
      !recordable(page.url) ||
      (was !== undefined && was.url === page.url && was.title === page.title)
    ) {
      return [];
    }
    return [
      { url: page.url, title: page.title, counted: was === undefined ? before !== undefined : was.url !== page.url },
    ];
  });

/** A visit's worth: its count, weighted by how long ago the last one was. */
export const worth = ({ count, last }: Visit, now: number): number => {
  const days = (now - last) / DAY;
  const weight = days <= 4 ? 100 : days <= 14 ? 70 : days <= 31 ? 50 : days <= 90 ? 30 : 10;
  return count * weight;
};

/** `visits` with the `most` worth most. */
const kept = (visits: Visits, now: number, most: number): Visits =>
  visits.length <= most ? visits : visits.toSorted((a, b) => worth(b, now) - worth(a, now)).slice(0, most);

/**
 * `visits` with `url` seen at `at`. A `counted` sighting is a visit; one that
 * is not, such as the title arriving after the address, only updates the
 * title. A new address counts once either way.
 */
export const recorded = (
  visits: Visits,
  url: string,
  title: string,
  at: number,
  counted: boolean,
  most = MOST_KEPT,
): Visits => {
  const was = visits.find((each) => each.url === url);
  if (was === undefined) {
    return kept([...visits, { url, title, count: 1, last: at }], at, most);
  }
  const now: Visit = {
    url,
    title: title === "" ? was.title : title,
    count: counted ? was.count + 1 : was.count,
    last: counted ? at : was.last,
  };
  return now.title === was.title && now.count === was.count
    ? visits
    : visits.map((each) => (each === was ? now : each));
};

export const forgotten = (visits: Visits, url: string): Visits => visits.filter((each) => each.url !== url);

/**
 * `visits` without the addresses last visited at `since` or later. Only the
 * last visit is kept, so an address visited before then too goes whole.
 */
export const clearedSince = (visits: Visits, since: number): Visits => visits.filter((each) => each.last < since);

/** The visits with every word of `typed` in the address or title, last visited first. */
export const newest = (visits: Visits, typed: string, most = 500): Visits =>
  visits
    .filter((visit) => matches(visit, typed))
    .toSorted((a, b) => b.last - a.last)
    .slice(0, most);

const wordsOf = (typed: string): string[] =>
  typed
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "");

/** Whether every word of `typed` is in the page's address or title; a blank line matches all. */
export const matches = (page: { readonly url: string; readonly title: string }, typed: string): boolean => {
  const text = `${shownUrl(page.url)} ${page.title}`.toLowerCase();
  return wordsOf(typed).every((word) => text.includes(word));
};

/** `saved` and `recent` as one history: counts added, the later visit and title kept. */
export const merged = (saved: Visits, recent: Visits, most = MOST_KEPT): Visits => {
  const all = new Map(saved.map((visit) => [visit.url, visit]));
  for (const visit of recent) {
    const was = all.get(visit.url);
    all.set(
      visit.url,
      was === undefined
        ? visit
        : {
            url: visit.url,
            title: visit.title === "" ? was.title : visit.title,
            count: was.count + visit.count,
            last: Math.max(was.last, visit.last),
          },
    );
  }
  const now = Math.max(0, ...[...all.values()].map(({ last }) => last));
  return kept([...all.values()], now, most);
};

/** Whether two addresses name one page, as `https://a.org` and `https://a.org/` do. */
export const samePage = (a: string, b: string): boolean =>
  URL.canParse(a) && URL.canParse(b) ? new URL(a).href === new URL(b).href : a === b;

export type OpenPage = {
  readonly key: string;
  readonly url: string;
  readonly profile: string | undefined;
  readonly isPrivate: boolean;
};

/**
 * The key of a page other than `from` that shows `url`, in `from`'s profile.
 * A private page and a normal one never switch to each other.
 */
export const tabShowing = (pages: readonly OpenPage[], url: string, from: OpenPage): string | undefined =>
  pages.find(
    (page) =>
      page.key !== from.key &&
      page.profile === from.profile &&
      page.isPrivate === from.isPrivate &&
      samePage(page.url, url),
  )?.key;

/** An address without its scheme, as it is matched and shown. */
export const shownUrl = (url: string): string => url.replace(/^https?:\/\//i, "");

const hostOf = (url: string): string => (URL.canParse(url) ? new URL(url).host.toLowerCase() : "");
const bareHost = (host: string): string => host.replace(/^www\./, "");

/**
 * The visits matching `typed`, best first: every word in its address or
 * title. One whose host starts with the line comes before the rest.
 */
export const suggested = (visits: Visits, typed: string, now: number, most = 6): Visits => {
  const line = typed.trim().toLowerCase();
  if (wordsOf(line).length === 0) {
    return [];
  }
  const tier = (visit: Visit) => (bareHost(hostOf(visit.url)).startsWith(line) ? 0 : 1);
  return visits
    .filter((visit) => matches(visit, line))
    .toSorted((a, b) => tier(a) - tier(b) || worth(b, now) - worth(a, now))
    .slice(0, most);
};

/**
 * What the address bar completes `typed` to as it is typed: the host, with or
 * without `www.`, that starts with it and whose visits are worth most.
 * `undefined` for a line with a space or a path, and for no such host. The
 * typed part keeps its case.
 */
export const completed = (visits: Visits, typed: string, now: number): string | undefined => {
  const line = typed.toLowerCase();
  if (line === "" || /[\s/]/.test(line)) {
    return undefined;
  }
  const hosts = new Map<string, number>();
  for (const visit of visits) {
    const host = hostOf(visit.url);
    const candidate = bareHost(host).startsWith(line) ? bareHost(host) : host.startsWith(line) ? host : undefined;
    if (candidate !== undefined && candidate !== line) {
      hosts.set(candidate, (hosts.get(candidate) ?? 0) + worth(visit, now));
    }
  }
  const [best] = [...hosts].toSorted(([, a], [, b]) => b - a);
  return best === undefined ? undefined : typed + best[0].slice(typed.length);
};

/** The history as saved. */
export const serialized = (visits: Visits): string => JSON.stringify({ version: 1, visits });

const isVisit = (value: unknown): value is Visit => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { url, title, count, last } = value as Record<string, unknown>;
  return typeof url === "string" && typeof title === "string" && typeof count === "number" && typeof last === "number";
};

/** The history in `text`, as serialized saves it; what it cannot read is dropped. */
export const parsed = (text: string): Visits => {
  try {
    const saved: unknown = JSON.parse(text);
    const visits = typeof saved === "object" && saved !== null ? (saved as { visits?: unknown }).visits : undefined;
    return Array.isArray(visits) ? visits.filter(isVisit) : [];
  } catch {
    return [];
  }
};
