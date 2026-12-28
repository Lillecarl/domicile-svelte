/** The keys the tray's icons are ordered and pinned by. */

/** The key extension `id`'s icon is remembered by. */
export const extensionKey = (id: string): string => `extension:${id}`;

/** The key application `id`'s icon is remembered by. */
export const statusNotifierKey = (id: string): string => `status-notifier:${id}`;
