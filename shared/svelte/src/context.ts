import { createContext } from "svelte";

/**
 * A typed context that may be missing: `use` gives `undefined` outside every
 * `provide`, where createContext's own getter throws. Both must be called
 * while a component starts.
 */
export const optionalContext = <T>(): { provide: (value: T) => T; use: () => T | undefined } => {
  const [get, set, has] = createContext<T>();
  return { provide: set, use: () => (has() ? get() : undefined) };
};
