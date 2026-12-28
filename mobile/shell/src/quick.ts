import type { Snippet } from "svelte";

/** One of the shade's quick settings, kept in the user's order by `key`. */
export type QuickTile = {
  key: string;
  /** Named under each, as a phone's are: a bare icon does not say it opens a panel. */
  caption: string;
  /** Two columns, for a tile that shows a level in its pill. */
  wide?: boolean;
  body: Snippet;
};

/** Where the quick settings' order is kept, as a list of keys. */
export const QUICK_ORDER = "phone.quickOrder";
