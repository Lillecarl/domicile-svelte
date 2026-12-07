import { mountShell } from "@domicile-svelte/svelte";

import Desktop from "./Desktop.svelte";

export { options } from "./options";

export const Shell = mountShell(Desktop);
