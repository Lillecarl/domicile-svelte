import { MediaQuery } from "svelte/reactivity";

import { fontsOf, PHONE_FAMILY, paint } from "./css";
import { pageSchemeOf } from "./schemes";
import { themeOf } from "./tinted8";

/**
 * Paint an app's own page for as long as the calling component lives: the
 * scheme `pageSchemeOf` picks, turning as the desk turns pages light or dark.
 * Call it while a component initialises, and render Root beside it.
 */
export const followPageTheme = (family = PHONE_FAMILY): void => {
  const light = new MediaQuery("(prefers-color-scheme: light)");
  $effect(() =>
    paint(document.documentElement, themeOf(pageSchemeOf(light.current)), fontsOf({ text: family, mono: "" })),
  );
};
