/** Bookmarked pages: pure functions. */

import { samePage, shownUrl } from "./visits";

export type Bookmark = {
  readonly url: string;
  readonly title: string;
  /** When it was added, in milliseconds since the epoch. */
  readonly added: number;
};

export type Bookmarks = readonly Bookmark[];

export const isBookmarked = (bookmarks: Bookmarks, url: string): boolean =>
  bookmarks.some((bookmark) => samePage(bookmark.url, url));

/** `bookmarks` with `url` removed if it is there, and added at `at` if not. */
export const toggled = (bookmarks: Bookmarks, url: string, title: string, at: number): Bookmarks =>
  isBookmarked(bookmarks, url)
    ? bookmarks.filter((bookmark) => !samePage(bookmark.url, url))
    : [...bookmarks, { url, title, added: at }];

/** `saved` with what was added before it loaded. */
export const merged = (saved: Bookmarks, recent: Bookmarks): Bookmarks => [
  ...saved.filter((bookmark) => !isBookmarked(recent, bookmark.url)),
  ...recent,
];

/** The bookmarks with every word of `typed` in the address or title, newest first. */
export const matching = (bookmarks: Bookmarks, typed: string, most = 4): Bookmarks => {
  const words = typed
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "");
  if (words.length === 0) {
    return [];
  }
  return bookmarks
    .filter((bookmark) => {
      const text = `${shownUrl(bookmark.url)} ${bookmark.title}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .toSorted((a, b) => b.added - a.added)
    .slice(0, most);
};

export const serialized = (bookmarks: Bookmarks): string => JSON.stringify({ version: 1, bookmarks });

const isBookmark = (value: unknown): value is Bookmark => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { url, title, added } = value as Record<string, unknown>;
  return typeof url === "string" && typeof title === "string" && typeof added === "number";
};

/** The bookmarks in `text`, as serialized saves them; what it cannot read is dropped. */
export const parsed = (text: string): Bookmarks => {
  try {
    const saved: unknown = JSON.parse(text);
    const list = typeof saved === "object" && saved !== null ? (saved as { bookmarks?: unknown }).bookmarks : undefined;
    return Array.isArray(list) ? list.filter(isBookmark) : [];
  } catch {
    return [];
  }
};
