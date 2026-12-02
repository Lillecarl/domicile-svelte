import Greeter from "@domicile-svelte/greeter";
import { mountShell } from "@domicile-svelte/svelte";
import { DeskTheme, paint } from "@domicile-svelte/theme";

// The greeter has no shell options: it wears the default scheme.
export const Shell = mountShell(Greeter, () => paint(document.documentElement, new DeskTheme().theme));
