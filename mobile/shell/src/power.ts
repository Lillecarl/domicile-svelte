// The screen's power, as a phone's: locking darkens it, the power key darkens
// a lit screen and lights a dark one, and a screen dark for the lock delay
// locks the session.

import { owe } from "@domicile-svelte/svelte";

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
  /** When the unlocked screen went dark, by the key or idle blanking; undefined while lit or locked. */
  darkSince: number | undefined;
  /** The last report, to tell a change from a repeat. */
  report: Report | undefined;
  owed: readonly Owed[];
};

export const IDLE_WAKE_MS = 1000;

export const initialPower: Power = {
  slept: false,
  idleEnded: -Infinity,
  darkSince: undefined,
  report: undefined,
  owed: [],
};

const slept = (power: Power): Power => owe({ ...power, slept: true }, "sleep");

/** Locking turns the screen off. The first report is the state at start, not a lock. */
export const reported = (power: Power, report: Report, now: number): Power => {
  const before = power.report;
  if (before?.locked === report.locked && before.idle === report.idle) {
    return power;
  }
  const heard = { ...power, report };
  const idleEnded = before?.idle === true && !report.idle;
  const lit = idleEnded ? { ...heard, idleEnded: now } : heard;
  if (report.locked) {
    const unlit = { ...lit, darkSince: undefined };
    return before?.locked === false ? slept(unlit) : unlit;
  }
  if (report.idle && before?.idle !== true) {
    return { ...lit, darkSince: lit.darkSince ?? now };
  }
  return idleEnded && !lit.slept ? { ...lit, darkSince: undefined } : lit;
};

export const woken = (power: Power): Power => owe({ ...power, slept: false, darkSince: undefined }, "wake");

/**
 * The desktop lit the screen on input the shell did not act on: a touch, or
 * the key the compositor took to wake the displays, which never reaches the
 * page. It is no longer the shell's sleep, and no lock waits.
 */
export const relit = (power: Power): Power => (power.slept ? { ...power, slept: false, darkSince: undefined } : power);

/** When the session locks, `delayMs` after the screen went dark; undefined when nothing waits. */
export const lockAt = (power: Power, delayMs: number): number | undefined =>
  power.darkSince === undefined ? undefined : power.darkSince + delayMs;

export const lockDue = (power: Power): Power =>
  power.darkSince === undefined ? power : owe({ ...power, darkSince: undefined }, "lock");

/** Whether the screen shows, and showed before this moment's input lit it. */
export const lit = (power: Power, now: number): boolean =>
  !power.slept && power.report?.idle !== true && now - power.idleEnded >= IDLE_WAKE_MS;

/** Whether someone can use the phone: the screen is lit and the session unlocked. */
export const inUse = (power: Power): boolean =>
  !power.slept && power.report?.locked === false && power.report.idle !== true;

/** Sleeps a lit screen; unlocked, the lock delay starts, and an earlier dark keeps its start. */
const darkened = (power: Power, now: number): Power =>
  power.report?.locked === false ? { ...slept(power), darkSince: power.darkSince ?? now } : slept(power);

export const pressed = (power: Power, now: number): Power => (lit(power, now) ? darkened(power, now) : woken(power));

/**
 * The shell's idle stage turns the screen off, as the key would; a dark
 * screen stays as it is. In a call no lock delay starts: a touch shows the
 * call again, to hang up, with no PIN before it.
 */
export const idled = (power: Power, now: number, inCall = false): Power =>
  !lit(power, now) ? power : inCall ? slept(power) : darkened(power, now);

/** The last call ended: an unlocked screen that went dark in it starts its lock delay. */
export const callEnded = (power: Power, now: number): Power =>
  power.slept && power.report?.locked === false ? { ...power, darkSince: power.darkSince ?? now } : power;

/**
 * A page that starts with the displays asleep and the session open: a shell
 * reloaded while the screen was dark. The lock delay starts now, and a touch
 * that lights the screen is the shell's wake, so the session stays open.
 */
export const adopted = (power: Power, now: number): Power =>
  power.slept || power.report?.locked !== false ? power : { ...power, slept: true, darkSince: power.darkSince ?? now };
