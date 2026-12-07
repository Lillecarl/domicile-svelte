/**
 * What the agents pill says: who is in control, what each agent reaches, the
 * windows it uses and what it did. Ported from manganese's sharing/Agents.tsx.
 */
import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { type Capturing, CapturingKind } from "@domicile-desktop/sdk/portal";

/** An agent the user let in. */
export type Agent = Extract<Capturing, { kind: CapturingKind.Agent }>;

/** How an agent uses a window: `taken` is one the user took from it. */
export type How = "typing" | "pointing" | "taken";

/** A window an agent uses, or that the user took from it. */
export type Use = { appId: string; how: How; title: string };

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const isAgent = (session: Capturing): session is Agent => session.kind === CapturingKind.Agent;

/** The seat the compositor gives `agent`'s session. */
export const seatId = (agent: Agent): string => `agent-${String(agent.id)}`;

/** What `agent` reaches, after "can see and use". */
export const reach = (agent: Agent): string =>
  agent.reach.kind === "desk"
    ? "your whole desktop"
    : LIST.format(agent.reach.windows.map(({ title }) => (title === "" ? "an untitled window" : title)));

/**
 * The windows `agent` uses, then those the user took from it. `title` names a
 * window by the app id its seat holds it by.
 */
export const usesOf = (agent: Agent, seats: readonly Seat[] | undefined, title: (appId: string) => string): Use[] => {
  const seat = seats?.find(({ id }) => id === seatId(agent));
  if (seat === undefined) {
    return [];
  }
  return [
    ...seat.holds
      .filter((appId) => !seat.taken.includes(appId))
      .map((appId) => ({
        appId,
        how: seat.focused === appId ? ("typing" as const) : ("pointing" as const),
        title: title(appId),
      })),
    ...seat.taken.map((appId) => ({ appId, how: "taken" as const, title: title(appId) })),
  ];
};

/** What the pill reads: the agent's name, "Agents" for several names. */
export const pillLabel = (agents: readonly Agent[]): string => {
  const names = new Set(agents.map(({ agent }) => agent));
  const [first] = agents;
  return names.size === 1 && first !== undefined ? first.agent : "Agents";
};

/** Several sessions named once, "2 Claude Code sessions" or "3 agents"; `undefined` for one. */
export const sessionsName = (agents: readonly Agent[]): string | undefined => {
  const [first] = agents;
  if (agents.length < 2 || first === undefined) {
    return undefined;
  }
  const names = new Set(agents.map(({ agent }) => agent));
  return names.size === 1 ? `${String(agents.length)} ${first.agent} sessions` : `${String(agents.length)} agents`;
};

/** How long ago `time` was at `now`, both in ms since the epoch. */
export const ago = (time: number, now: number): string => {
  const since = now - time;
  if (since < MINUTE_MS) {
    return "just now";
  }
  return since < HOUR_MS
    ? `${String(Math.floor(since / MINUTE_MS))} min ago`
    : `${String(Math.floor(since / HOUR_MS))} hr ago`;
};

/** What a row of the panel says an agent does in its window. */
export const HOW: Readonly<Record<How, string>> = {
  pointing: "Pointing",
  taken: "Paused: you're using it",
  typing: "Typing",
};
