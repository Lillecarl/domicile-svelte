// Code that moves things asks here whether the user wants less motion. CSS
// transitions need not: the theme's Root zeroes their durations for it.
import { prefersReducedMotion } from "svelte/motion";
import { fade, slide, type TransitionConfig } from "svelte/transition";

/** How long a quick change takes: a toast or a level appearing. */
export const QUICK_MS = 150;

/** Whether the user asked for less motion: things jump to where they go. */
export const reducedMotion = (): boolean => prefersReducedMotion.current;

/** `ms`, or none when the user asked for less motion. */
export const motionMs = (ms: number): number => (reducedMotion() ? 0 : ms);

/** A quick fade in and out, for `transition:quickFade`. */
export const quickFade = (node: Element): TransitionConfig => fade(node, { duration: motionMs(QUICK_MS) });

/** A quick slide open and shut, for `transition:quickSlide`. */
export const quickSlide = (node: Element): TransitionConfig => slide(node, { duration: motionMs(QUICK_MS) });
