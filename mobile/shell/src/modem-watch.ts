import type { Result } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import type { Domicile } from "@domicile-desktop/sdk/shell";
import { type ModemSnapshot, watchModem } from "@domicile-svelte/modem";
import { sharedWatch, type Watch, whileUnlocked } from "@domicile-svelte/svelte";
import { createContext } from "svelte";

/** The modem and its texts, read once for the whole shell, and not while the desk is locked. */
export type ModemWatch = Watch<Result<ModemSnapshot, SystemError>>;

const [useModemWatch, setModemWatch] = createContext<ModemWatch>();
export { useModemWatch };

/** Gives the components below one {@link ModemWatch}. */
export const provideModemWatch = ({ dbus, session }: Pick<Domicile, "dbus" | "session">): ModemWatch =>
  setModemWatch(sharedWatch(whileUnlocked(session, (on) => watchModem(dbus, on))));
