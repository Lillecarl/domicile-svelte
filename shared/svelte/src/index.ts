export {
  type DeskPoint,
  type DeskRect,
  type Point,
  type Rect,
  type Screen,
  type ScreenPoint,
  type ScreenRect,
  atOffset,
  between,
  bottomLeftOf,
  bottomOf,
  clipped,
  contains,
  deskPoint,
  deskRect,
  deskRectAt,
  offsetIn,
  rightOf,
  screenBounds,
  toDesk,
  toScreen,
} from "./coords";
export { deskArea, elementAt, fixedHost, observeScreen, pointerAt, rectOf, screenOf } from "./screen";
export { Back, type GoBack, provideBack, useBack } from "./back";
export { optionalContext } from "./context";
export { Keyboard, type KeyboardHome, provideKeyboard, useKeyboard, windowsHome } from "./keyboard";
export { mountShell, useDomicile } from "./desktop";
export { mountApp } from "./app";
export { type Copying, useCopying } from "./copying.svelte";
export { followRequests } from "./requests";
export { KEYBOARD_GROUP, keepFieldsAboveKeyboard } from "./above-keyboard";
export { watch } from "./watch.svelte";
export { fromListening, listen, type Watch } from "./listen.svelte";
export { acrossLocks } from "./across-locks";
export { cameraToward, type Facing } from "./camera-toward";
export { sharedWatch } from "./shared-watch";
export { whileUnlocked } from "./while-unlocked";
export { holdAwake } from "./hold";
export { type Retainable, retainable, useRetained } from "./retained.svelte";
export { minutes, now, ticking } from "./now.svelte";
export { Requests } from "./requests.svelte";
export { type Command, helpOf, runWords, serveCommands } from "./commands";
export { grabGestures } from "./grab";
export { HOLD_MS, tapOrHold } from "./tap-or-hold";
export { type DragView, arrange, dragToReorder, moveTo, parseKeys } from "./reorder";
export { type Owing, owe, paid } from "./owing";
export { payOwed } from "./owing.svelte";
export { KeyboardStandIns, provideKeyboardStandIns, useKeyboardStandIns } from "./stand-in.svelte";
export { InOrder } from "./in-order";
export { onPressOutside, outsideOf, PART_OF_EVERY_SURFACE } from "./outside";
export { showScreenKeyboard, typeNow } from "./typing";
export { Latest } from "./latest";
export { rerun, RETRY_MS, type ServiceWatch, watchService } from "./watch-service";
export { motionMs, QUICK_MS, quickFade, quickSlide, reducedMotion } from "./motion";
export { after, type Cancel, coalesce, type Coalesced, every, type Slot, sleep, Timers, useTimers } from "./timers";
export { describe, failed } from "./failure";
export { fold } from "./fold";
export {
  applyPreferences,
  DEFAULT_PREFERENCES,
  failedOnce,
  followPreferences,
  type Hand,
  type Preferences,
  PREFERENCES_FILE,
  preferencesOf,
  preferencesSaver,
  preferencesText,
  STATE_DIRECTORY,
} from "./preferences";
export { makeWebview, marksMotion, type Motion, setMotion } from "./embed";
