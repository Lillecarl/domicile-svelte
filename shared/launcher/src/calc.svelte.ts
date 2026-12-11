import { evaluate, shown } from "./calc";
import type { Source } from "./item";

/**
 * A row with the value of a typed sum. Choosing it does nothing: the shell
 * page's navigator.clipboard.writeText reaches no Wayland selection
 * (measured on a nested desk), and the SDK can only re-copy history rows.
 */
export const calcSource = (icon?: () => string | undefined): Source => ({
  search: (query) => {
    const value = evaluate(query);
    return value === undefined
      ? []
      : [{ key: "calc", label: `= ${shown(value)}`, detail: "calculator", icon: icon?.(), run: () => undefined }];
  },
});
