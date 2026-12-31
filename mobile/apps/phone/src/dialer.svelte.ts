/**
 * The app's state: the modem and its calls, the call log and the contacts.
 * Each call is followed from when it shows until it ends, then logged and
 * dropped from ModemManager. Call audio follows the calls the modem carries;
 * imsd plays and records its calls through PipeWire itself.
 */
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { tapFeedback } from "@domicile-svelte/screen-keyboard/feedback";
import {
  accept,
  AudioMode,
  type Call,
  CallLine,
  type CallRecord,
  CallState,
  type Contact,
  contactFor,
  deleteCall,
  dial,
  enableSpeaker,
  hangup,
  isLive,
  lineFor,
  loadCalls,
  loadContacts,
  type LogFiles,
  type Modem,
  type ModemBus,
  type ModemSnapshot,
  muteMic,
  recordOf,
  saveCalls,
  selectMode,
  sendTones,
  watchModem,
} from "@domicile-svelte/modem";
import { InOrder, Timers, failed } from "@domicile-svelte/svelte";

export type DialerDesktop = {
  bus: ModemBus;
  files: LogFiles & Pick<Files, "readDir">;
};

/** `last` as last seen: imsd forgets a call as it ends, before a read sees it terminated. */
type Followed = { startedAt: Date; answeredAt: Date | undefined; declined: boolean; last: Call };

/** How long a call that ended stays on screen, in ms. */
const ENDED_SHOWN = 2000;

/** Calls that need the sound card in call mode: the modem's, but one still ringing in. */
const needsAudio = (call: Call) => call.line === CallLine.Modem && isLive(call) && call.state !== CallState.RingingIn;

const key = ({ line, path }: Call) => `${line}:${path}`;

export class Dialer {
  modem = $state<Modem>();
  /** Whether ModemManager has answered once: until then there is no telling. */
  heard = $state(false);
  /** Whether imsd is registered, so calls go over it. */
  ims = $state(false);
  problem = $state<string>();

  dismissProblem(): void {
    this.problem = undefined;
  }

  calls = $state.raw<Call[]>([]);
  log = $state.raw<CallRecord[]>([]);
  contacts = $state.raw<Contact[]>([]);
  loaded = $state(false);
  speaker = $state(false);
  muted = $state(false);
  /** A call that just ended, still shown with how it ended. */
  ended = $state<{ call: Call; record: CallRecord }>();
  /** When the shown call went active, for its clock. */
  answeredAt = $state<Date>();

  /** The call to show: the live one, a ringing one first; else one that just ended. */
  readonly current = $derived(
    this.calls.find((call) => call.state === CallState.RingingIn) ?? this.calls.find(isLive) ?? this.ended?.call,
  );
  readonly recents = $derived([...this.log].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)));

  #desktop: DialerDesktop;
  #ready: Promise<boolean>;
  #followed = new Map<string, Followed>();
  readonly #writes = new InOrder();
  // Snapshots apart from writes: a snapshot waits on its own writes.
  readonly #snapshots = new InOrder();
  #audio = false;
  // The page makes one Dialer and keeps it until it closes, so its timers never end before it.
  readonly #timers = new Timers();

  constructor(desktop: DialerDesktop) {
    this.#desktop = desktop;
    this.#ready = this.#load();
  }

  async #load(): Promise<boolean> {
    const [log, contacts] = await Promise.all([loadCalls(this.#desktop.files), loadContacts(this.#desktop.files)]);
    this.contacts = contacts;
    return log.match({
      Ok: (entries) => {
        this.log = entries;
        this.loaded = true;
        return true;
      },
      Err: (error) => {
        this.problem = `The call log can't be read: ${error.message}`;
        return false;
      },
    });
  }

  /** A keypad key's tap: a vibration, as feedbackd's profile allows. */
  tapped(): void {
    tapFeedback(this.#desktop.bus, "org.domicile.Phone");
  }

  /** Watch the modem until the answer is called. */
  start(): () => void {
    return watchModem(this.#desktop.bus, (snapshot) =>
      snapshot.match({
        Ok: (read) => {
          this.heard = true;
          if (this.problem?.startsWith("ModemManager:") === true) {
            this.problem = undefined;
          }
          this.#snapshots.run(() => this.#take(read)).catch(failed("[call] snapshot"));
        },
        Err: (error) => {
          this.heard = true;
          this.modem = undefined;
          this.problem = `ModemManager: ${error.message}`;
        },
      }),
    );
  }

  async #take({ modem, calls, ims }: ModemSnapshot): Promise<void> {
    this.modem = modem;
    this.ims = ims;
    this.calls = [...calls];
    const now = new Date();
    // A call that ended before the app saw it, such as one left from an
    // earlier run, is not followed: there is nothing true to log of it.
    for (const call of calls.filter((each) => isLive(each) || this.#followed.has(key(each)))) {
      const followed = this.#followed.get(key(call)) ?? {
        startedAt: now,
        answeredAt: undefined,
        declined: false,
        last: call,
      };
      followed.last = call;
      if (call.state === CallState.Active && followed.answeredAt === undefined) {
        followed.answeredAt = now;
      }
      this.#followed.set(key(call), followed);
    }
    const shown = this.calls.find(isLive);
    this.answeredAt = shown === undefined ? undefined : this.#followed.get(key(shown))?.answeredAt;
    await this.#route();
    // A call that ended, or that went away before it was seen to end.
    const live = new Set(calls.filter(isLive).map(key));
    for (const [each, followed] of [...this.#followed].filter(([each]) => !live.has(each))) {
      this.#followed.delete(each);
      await this.#finish(calls.find((call) => key(call) === each) ?? followed.last, followed, now);
    }
  }

  async #finish(call: Call, followed: Followed, now: Date): Promise<void> {
    const record = recordOf(call, followed.startedAt, followed.answeredAt, now, followed.declined);
    this.ended = { call, record };
    this.#timers.after(ENDED_SHOWN, () => {
      if (this.ended?.record.id === record.id) {
        this.ended = undefined;
      }
    });
    if (await this.#ready) {
      this.log = [...this.log, record];
      await this.#save();
    }
    if (this.modem !== undefined) {
      await deleteCall(this.#desktop.bus, this.modem.path, call);
    }
  }

  /** Put the sound card in call mode while a call needs it, and back after. */
  async #route(): Promise<void> {
    const wanted = this.calls.some(needsAudio);
    if (wanted === this.#audio) {
      return;
    }
    this.#audio = wanted;
    const dbus = this.#desktop.bus;
    const selected = await selectMode(dbus, wanted ? AudioMode.Call : AudioMode.Default);
    selected.match({ Ok: () => undefined, Err: (error) => (this.problem = `Call audio: ${error.message}`) });
    if (!wanted) {
      this.speaker = false;
      this.muted = false;
    }
  }

  #save(): Promise<boolean> {
    return this.#writes
      .run(async () =>
        (await saveCalls(this.#desktop.files, $state.snapshot(this.log))).match({
          Ok: () => true,
          Err: (error) => {
            this.problem = `The call log can't be written: ${error.message}`;
            return false;
          },
        }),
      )
      .catch((error: unknown) => {
        this.problem = `The call log can't be written: ${String(error)}`;
        return false;
      });
  }

  /** The contact's name for `number`, or undefined. */
  nameOf(number: string): string | undefined {
    return contactFor(this.contacts, number)?.name;
  }

  async dial(number: string): Promise<void> {
    if (this.modem === undefined) {
      this.problem = "There is no modem.";
      return;
    }
    (await dial(this.#desktop.bus, this.modem.path, number, lineFor(number, this.ims))).match({
      Ok: () => (this.problem = undefined),
      Err: (error) => (this.problem = `The call did not start: ${error.message}`),
    });
  }

  async answer(call: Call): Promise<void> {
    (await accept(this.#desktop.bus, call)).match({
      Ok: () => undefined,
      Err: (error) => (this.problem = `The call was not answered: ${error.message}`),
    });
  }

  async hangup(call: Call): Promise<void> {
    const followed = this.#followed.get(key(call));
    if (followed !== undefined && call.state === CallState.RingingIn) {
      followed.declined = true;
    }
    (await hangup(this.#desktop.bus, call)).match({
      Ok: () => undefined,
      Err: (error) => (this.problem = `The call did not hang up: ${error.message}`),
    });
  }

  async tone(call: Call, digit: string): Promise<void> {
    await sendTones(this.#desktop.bus, call, digit);
  }

  async toggleSpeaker(): Promise<void> {
    const on = !this.speaker;
    (await enableSpeaker(this.#desktop.bus, on)).match({
      Ok: () => void (this.speaker = on),
      Err: (error) => void (this.problem = `Speaker: ${error.message}`),
    });
  }

  async toggleMute(): Promise<void> {
    const mute = !this.muted;
    (await muteMic(this.#desktop.bus, mute)).match({
      Ok: () => void (this.muted = mute),
      Err: (error) => void (this.problem = `Microphone: ${error.message}`),
    });
  }
}
