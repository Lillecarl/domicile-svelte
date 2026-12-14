import type { Domicile } from "@domicile-desktop/sdk/shell";
import { mdLock, mdLogout, mdPower, mdPowerSleep, mdRestart } from "@domicile-svelte/theme/glyphs";
import { failed } from "@domicile-svelte/svelte";

/** One choice of the power menu. */
export type Action = {
  readonly id: "lock" | "logout" | "suspend" | "restart" | "poweroff";
  readonly label: string;
  /** What the countdown says it does. */
  readonly doing: string;
  readonly icon: string;
  /** Other words that find it in the launcher. */
  readonly aliases: readonly string[];
  /** The command it runs; none for lock, which asks the compositor. */
  readonly argv?: readonly string[];
  /** It ends the session, so a countdown comes first. */
  readonly countdown: boolean;
};

/** How long the countdown runs before it acts. */
export const COUNTDOWN_S = 5;

// `-i`: the person chose it, so an inhibitor must not refuse it. Log out
// ends this login session, which returns to the greeter.
export const ACTIONS: readonly Action[] = [
  { id: "lock", label: "Lock", doing: "Locking", icon: mdLock, aliases: [], countdown: false },
  {
    id: "logout",
    label: "Log out",
    doing: "Logging out",
    icon: mdLogout,
    aliases: ["sign out", "exit"],
    argv: ["sh", "-c", 'exec loginctl terminate-session "$XDG_SESSION_ID"'],
    countdown: true,
  },
  {
    id: "suspend",
    label: "Suspend",
    doing: "Suspending",
    icon: mdPowerSleep,
    aliases: ["sleep"],
    argv: ["systemctl", "-i", "suspend"],
    countdown: false,
  },
  {
    id: "restart",
    label: "Restart",
    doing: "Restarting",
    icon: mdRestart,
    aliases: ["reboot"],
    argv: ["systemctl", "-i", "reboot"],
    countdown: true,
  },
  {
    id: "poweroff",
    label: "Power off",
    doing: "Powering off",
    icon: mdPower,
    aliases: ["shut down", "shutdown"],
    argv: ["systemctl", "-i", "poweroff"],
    countdown: true,
  },
];

/** Do `action` now: lock asks the compositor, the rest run their command. Failures go to the log. */
export const perform = ({ session, processes }: Pick<Domicile, "session" | "processes">, action: Action): void => {
  if (action.argv === undefined) {
    session.lock();
    return;
  }
  const fail = failed(`[power] ${action.label}`);
  processes
    .run(action.argv)
    .then((result) =>
      result.match({
        Ok: ({ code, stderr }) => (code === 0 ? undefined : fail(stderr)),
        Err: fail,
      }),
    )
    .catch(fail);
};

/** The actions with these ids, in the menu's order. */
export const actionsOf = (ids: readonly Action["id"][]): Action[] => ACTIONS.filter(({ id }) => ids.includes(id));

/**
 * The actions whose label or an alias starts a word with each word of
 * `query`. A blank query finds none, so they stay out of the launcher's
 * first page.
 */
export const actionsFor = (query: string): Action[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const starts = (text: string, word: string) =>
    text
      .toLowerCase()
      .split(/\s+/)
      .some((part) => part.startsWith(word));
  return ACTIONS.filter(({ label, aliases }) =>
    words.every((word) => [label, ...aliases].some((text) => starts(text, word))),
  );
};
