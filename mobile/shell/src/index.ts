import { mountShell } from "@domicile-svelte/svelte";

import Phone from "./Phone.svelte";

export { options } from "./options";

export const Shell = mountShell(Phone);
