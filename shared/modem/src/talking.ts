/**
 * Whose conversation Messages shows, as the query of its page's address: the
 * shell reads it from the window, and raises no notification for a text that
 * is on the screen already. The fragment is free for what the shell asks.
 */
const WITH = "with";

/** The query for the conversation with `number`. */
export const talkingQuery = (number: string): string => `?${new URLSearchParams({ [WITH]: number }).toString()}`;

/** The number whose conversation the page at `url` shows, if it shows one. */
export const talkingTo = (url: string): string | undefined => URL.parse(url)?.searchParams.get(WITH) ?? undefined;
