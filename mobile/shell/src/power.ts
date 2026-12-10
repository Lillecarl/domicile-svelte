// The screen's power, as a phone's: locking darkens it, and the power key
// locks a lit screen and lights a dark one.

/** What the shell must tell the desktop. */
export type Owed = "lock" | "sleep" | "wake";

/** A desktop report. */
export type Report = {
  locked: boolean;
  /** Whether idle blanking darkened the screen. */
  idle: boolean;
};

export type Power = {
  /** Whether the shell put the screen to sleep; idle blanking is `idle`. */
  slept: boolean;
  /**
   * When idle blanking last ended. The engine lights an idle screen on any
   * input, the power key's too, before the key reaches the page: a press
   * just after that is the press that lit it.
   */
  idleEnded: number;
  /** The last report, to tell a change from a repeat. */
  report: Report | undefined;
  owed: readonly Owed[];
};

export const IDLE_WAKE_MS = 1000;

export const initialPower: Power = { slept: false, idleEnded: -Infinity, report: undefined, owed: [] };

const slept = (power: Power, ...owed: Owed[]): Power => ({
  ...power,
  slept: true,
  owed: [...power.owed, ...owed, "sleep"],
});

/** Locking turns the screen off. The first report is the state at start, not a lock. */
export const reported = (power: Power, report: Report, now: number): Power => {
  const before = power.report;
  if (before?.locked === report.locked && before.idle === report.idle) {
    return power;
  }
  const heard = { ...power, report };
  const lit = before?.idle === true && !report.idle ? { ...heard, idleEnded: now } : heard;
  return before?.locked === false && report.locked ? slept(lit) : lit;
};

export const woken = (power: Power): Power => ({ ...power, slept: false, owed: [...power.owed, "wake"] });

/** A touch lights the screen, so it is no longer the shell's sleep. */
export const touched = (power: Power): Power => (power.slept ? { ...power, slept: false } : power);

export const pressed = (power: Power, now: number): Power =>
  power.slept || power.report?.idle === true || now - power.idleEnded < IDLE_WAKE_MS
    ? woken(power)
    : slept(power, "lock");

/** The shell did what was owed. */
export const told = (power: Power, owed: readonly Owed[]): Power =>
  owed.length === 0 ? power : { ...power, owed: power.owed.slice(owed.length) };
