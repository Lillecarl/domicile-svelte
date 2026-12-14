/**
 * An Electron app's wishes for its window. The shim takes each state the
 * shell tells a window as the window's new wish, so every state comes back
 * as a wish. A wish is acted on only where it differs from what the window
 * is: one that only echoes a state is no request. Acting on echoes looped
 * forever whenever two states were in flight, as after a reload restored a
 * window unmaximized that the engine still held maximized: each echo undid
 * the commit before it.
 */

export type Wants = { readonly fullscreen: boolean; readonly maximized: boolean; readonly minimized: boolean };

export const NO_WANTS: Wants = { fullscreen: false, maximized: false, minimized: false };

/** What the shell does about a window whose wish went from `was` to `now`, while it `is` as given. */
export type Asked = {
  readonly fullscreen?: boolean;
  readonly maximized?: boolean;
  /** Park it, or bring it back from the parked row. */
  readonly minimized?: boolean;
};

const asks = (was: boolean, now: boolean, is: boolean): boolean => now !== was && now !== is;

export const askedOf = (was: Wants, now: Wants, is: Wants): Asked => ({
  ...(asks(was.fullscreen, now.fullscreen, is.fullscreen) ? { fullscreen: now.fullscreen } : {}),
  ...(asks(was.maximized, now.maximized, is.maximized) ? { maximized: now.maximized } : {}),
  ...(asks(was.minimized, now.minimized, is.minimized) ? { minimized: now.minimized } : {}),
});
