import { failed } from "@domicile-svelte/svelte";

import { evaluate, shown } from "./calc";
import type { Source } from "./item";

/**
 * A row with the value of a typed sum; choosing it copies the value. On a
 * nested desk the copy stays in the desk's own pages.
 */
export const calcSource = (icon?: () => string | undefined): Source => ({
  search: (query) => {
    const value = evaluate(query);
    if (value === undefined) {
      return [];
    }
    const result = shown(value);
    return [
      {
        key: "calc",
        label: `= ${result}`,
        detail: "Copy the result",
        icon: icon?.(),
        run: () => navigator.clipboard.writeText(result).catch(failed("[launcher] copy the result")),
      },
    ];
  },
});
