import { type Component, mount } from "svelte";

import { keepFieldsAboveKeyboard } from "./above-keyboard";
import { touchPresses } from "./touch-press";
import { noTouchSelection } from "./touch-selection";

/**
 * Mount an app's root component in `root`, with what every app document
 * needs: a focused field's form stays whole above the on-screen keyboard,
 * and a finger held on it selects no text and opens no menu but in fields
 * and what is marked `data-selectable`. A button counts a finger that holds it
 * or presses beside another finger.
 * The app module's `main`, and its demo's, call it.
 */
export const mountApp = <Props extends Record<string, unknown>>(
  component: Component<Props>,
  root: HTMLElement,
  props: Props,
): void => {
  mount(component, { target: root, props });
  keepFieldsAboveKeyboard();
  touchPresses();
  noTouchSelection();
};
