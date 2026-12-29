import { mountShell } from "@domicile-svelte/svelte";
import { DeskTheme, fontsOf, PHONE_FAMILY, paint } from "@domicile-svelte/theme";

import PhoneGreeter from "./PhoneGreeter.svelte";

// The greeter has no shell options: it wears the default scheme.
export const Shell = mountShell(PhoneGreeter, () =>
  paint(document.documentElement, new DeskTheme().theme, fontsOf({ text: PHONE_FAMILY, mono: "" })),
);
