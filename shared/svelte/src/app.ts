import { type Component, mount } from "svelte";

import { keepFieldsAboveKeyboard } from "./above-keyboard";

/**
 * Mount an app's root component in `root`, with what every app document
 * needs: a focused field's form stays whole above the on-screen keyboard.
 * The app module's `main`, and its demo's, call it.
 */
export const mountApp = <Props extends Record<string, unknown>>(
  component: Component<Props>,
  root: HTMLElement,
  props: Props,
): void => {
  mount(component, { target: root, props });
  keepFieldsAboveKeyboard();
};
