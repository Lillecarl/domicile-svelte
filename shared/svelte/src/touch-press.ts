/**
 * Presses that the engine drops. It gives a finger's `click` only for a short
 * tap by one finger: a button held until the context menu's time, or pressed
 * while another finger is down, shows its pressed look and does nothing.
 */

import { between, type DeskPoint } from "./coords";
import { elementAt, pointerAt } from "./screen";

/** What a finger presses. */
const PRESSED = 'button, [role="button"], [role="menuitem"]';

/** How far a finger may slip and still press, in CSS px: the engine's own limit for a tap. */
const SLIP = 15;

interface Press {
  readonly control: HTMLElement;
  readonly from: DeskPoint;
  /** The engine gives this press no click. */
  readonly dropped: boolean;
}

const slipped = ({ from }: Press, event: PointerEvent): boolean => {
  const { x, y } = between(from, pointerAt(event));
  return Math.hypot(x, y) > SLIP;
};

/**
 * Presses in `doc` count when the finger lifts off the button it landed on,
 * however long it stayed and whatever other fingers do. A control with a hold
 * of its own keeps it: it cancels the `contextmenu`, or acts on pointer events
 * as `tapOrHold` does. Returns the function that stops it.
 *
 * Call it before anything that cancels every `contextmenu` of `doc`, such as
 * `noTouchSelection`: a cancelled one is read as a control's own hold.
 */
export const touchPresses = (doc: Document = document): (() => void) => {
  const fingers = new Set<number>();
  const presses = new Map<number, Press>();
  /** Fingers whose click is already given, in case the engine gives one too. */
  const given = new Set<number>();
  let giving = false;

  const down = (event: PointerEvent) => {
    if (event.pointerType !== "touch") {
      return;
    }
    fingers.add(event.pointerId);
    given.delete(event.pointerId);
    const control = event.target instanceof Element ? event.target.closest<HTMLElement>(PRESSED) : null;
    if (control !== null) {
      presses.set(event.pointerId, { control, from: pointerAt(event), dropped: false });
    }
    if (fingers.size > 1) {
      for (const [id, press] of presses) {
        presses.set(id, { ...press, dropped: true });
      }
    }
  };
  const moved = (event: PointerEvent) => {
    const press = presses.get(event.pointerId);
    if (press !== undefined && slipped(press, event)) {
      presses.delete(event.pointerId);
    }
  };
  const gone = (event: PointerEvent) => {
    fingers.delete(event.pointerId);
    presses.delete(event.pointerId);
  };
  const up = (event: PointerEvent) => {
    const press = presses.get(event.pointerId);
    gone(event);
    if (
      press === undefined ||
      !press.dropped ||
      slipped(press, event) ||
      !press.control.isConnected ||
      press.control.matches(":disabled") ||
      !press.control.contains(elementAt(pointerAt(event)))
    ) {
      return;
    }
    given.add(event.pointerId);
    giving = true;
    const { x, y } = pointerAt(event);
    // `detail` as a pointer's click has it: 0 would say that a key pressed it.
    press.control.dispatchEvent(
      new PointerEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
        detail: 1,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        clientX: x,
        clientY: y,
      }),
    );
    giving = false;
  };
  const held = (event: Event) => {
    for (const [id, press] of presses) {
      if (event.target instanceof Node && press.control.contains(event.target)) {
        if (event.defaultPrevented) {
          presses.delete(id);
        } else {
          presses.set(id, { ...press, dropped: true });
        }
      }
    }
  };
  const clicked = (event: Event) => {
    if (!giving && event instanceof PointerEvent && given.delete(event.pointerId)) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  };

  const listeners = new AbortController();
  const { signal } = listeners;
  // First to hear each one: a control may stop it on its way.
  doc.addEventListener("pointerdown", down, { capture: true, signal });
  doc.addEventListener("pointermove", moved, { capture: true, signal });
  doc.addEventListener("pointerup", up, { capture: true, signal });
  doc.addEventListener("pointercancel", gone, { capture: true, signal });
  doc.addEventListener("click", clicked, { capture: true, signal });
  // Last, to see whether a control cancelled it.
  doc.addEventListener("contextmenu", held, { signal });
  return () => listeners.abort();
};
