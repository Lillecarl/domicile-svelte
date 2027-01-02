/**
 * The app's state: the modem and its calls, the call log and the contacts.
 * Each call is followed from when it shows until it ends, then logged and
 * dropped from ModemManager. The shell routes the calls' audio; Speaker and
 * Mute switch it here, and show it as it is.
 */
import type { Result } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { tapFeedback } from "@domicile-svelte/screen-keyboard/feedback";
import {
  accept,
  appendCalls,
  type Call,
  callKey,
  comesIn,
  CallLine,
  type CallRecord,
  type CallSound,
  type CallSwitches,
  type Contact,
  contactFor,
  dial,
  type Ended,
  follow,
  type Following,
  foremost,
  forgetEnded,
  hangup,
  holdAndAccept,
  hungUp,
  isLive,
  type LineSnapshot,
  lineFor,
  loadContacts,
  type LogFiles,
  type Modem,
  type ModemBus,
  muteCall,
  needsAudio,
  putOnSpeaker,
  recordImsCall,
  sendTones,
  SWITCHES_OFF,
  switchesOf,
  watchCallLog,
  watchLine,
  watchSwitches,
} from "@domicile-svelte/modem";
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { Audio } from "@domicile-desktop/system-audio/audio";
import { InOrder, Timers, failed } from "@domicile-svelte/svelte";

export type DialerDesktop = {
  bus: ModemBus;
  files: LogFiles & Pick<Files, "readDir" | "watch">;
  sound: CallSound;
};

/** How long a call that ended stays on screen, in ms. */
const ENDED_SHOWN = 2000;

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
  /** A call that just ended, still shown with how it ended. */
  ended = $state<{ call: Call; record: CallRecord }>();
  /** When the shown call went active, for its clock. */
  answeredAt = $state<Date>();

  /** The call to show: the live one, one that comes in first; else one that just ended. */
  readonly current = $derived(foremost(this.calls) ?? this.ended?.call);
  /** The live call behind the one that shows: on while that one comes in, on hold after. */
  readonly other = $derived(this.calls.find((call) => isLive(call) && !comesIn(call) && call !== this.current));
  /** The sound server's state, once it has said it. */
  #sound = $state.raw<Audio>();
  /** callaudiod's switches, while the modem has a call. */
  #modemSwitches = $state.raw<CallSwitches>();
  readonly #switches = $derived(
    this.current === undefined || this.current === this.ended?.call
      ? SWITCHES_OFF
      : switchesOf(this.current, { sound: this.#sound, modem: this.#modemSwitches }),
  );
  readonly speaker = $derived(this.#switches.speaker);
  readonly muted = $derived(this.#switches.muted);
  readonly recents = $derived([...this.log].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)));

  #desktop: DialerDesktop;
  /** Ended calls that are not in the log yet. */
  #unlogged: readonly CallRecord[] = [];
  #following: Following = new Map();
  readonly #snapshots = new InOrder();
  /** Ends the watch of callaudiod's switches: a watch at any other time would start it. */
  #stopSwitches: (() => void) | undefined;
  // The page makes one Dialer and keeps it until it closes, so its timers never end before it.
  readonly #timers = new Timers();

  constructor(desktop: DialerDesktop) {
    this.#desktop = desktop;
  }

  /** The log on disk, which the shell writes too, for a call that ends on the locked phone. */
  #read(log: Result<CallRecord[], SystemError>): void {
    log.match({
      Ok: (entries) => {
        this.log = entries;
        if (!this.loaded) {
          loadContacts(this.#desktop.files)
            .then((contacts) => (this.contacts = contacts))
            .catch(failed("[call] contacts"));
        }
        this.loaded = true;
      },
      Err: (error) => {
        // The watch reads it again after the unlock.
        if (error.kind !== SystemErrorKind.Locked) {
          this.problem = `The call log can't be read: ${error.message}`;
        }
      },
    });
  }

  /** A keypad key's tap: a vibration, as feedbackd's profile allows. */
  tapped(): void {
    tapFeedback(this.#desktop.bus, "org.domicile.Phone");
  }

  /** Watch the modem until the answer is called. */
  start(): () => void {
    const stopLog = watchCallLog(this.#desktop.files, (log) => this.#read(log));
    const stopLine = watchLine(this.#desktop.bus, (snapshot) =>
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
    const stopSound = this.#desktop.sound.watch((audio) => {
      this.#sound = audio;
    });
    return () => {
      stopLog();
      stopLine();
      stopSound();
      this.#watchModemSwitches(false);
    };
  }

  async #take({ modem, calls, ims }: LineSnapshot): Promise<void> {
    const locked = ims === undefined;
    this.modem = modem;
    this.ims = ims ?? this.ims;
    this.calls = [...calls];
    const { following, ended } = follow(this.#following, calls, new Date());
    this.#following = following;
    const shown = foremost(this.calls);
    this.answeredAt = shown === undefined ? undefined : following.get(callKey(shown))?.answeredAt;
    this.#watchModemSwitches(needsAudio(calls, CallLine.Modem));
    ended.forEach((each) => this.#show(each));
    if (locked) {
      // The shell logs these: it runs also where no Phone window does.
      return;
    }
    this.#unlogged = [...this.#unlogged, ...ended.map(({ record }) => record)];
    if (this.#unlogged.length > 0) {
      await this.#save();
    }
    if (modem !== undefined) {
      await forgetEnded(this.#desktop.bus, modem.path, calls);
    }
  }

  #show(ended: Ended): void {
    this.ended = ended;
    this.#timers.after(ENDED_SHOWN, () => {
      if (this.ended?.record.id === ended.record.id) {
        this.ended = undefined;
      }
    });
  }

  #watchModemSwitches(on: boolean): void {
    if (on) {
      this.#stopSwitches ??= watchSwitches(this.#desktop.bus)((switches) => (this.#modemSwitches = switches));
      return;
    }
    this.#stopSwitches?.();
    this.#stopSwitches = undefined;
    this.#modemSwitches = undefined;
  }

  async #save(): Promise<void> {
    (await appendCalls(this.#desktop.files, this.#unlogged)).match({
      Ok: (log) => {
        this.log = log;
        this.#unlogged = [];
      },
      Err: (error) => {
        this.problem = `The call log can't be written: ${error.message}`;
      },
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

  /** Holds the call that is on and takes the held one, or just takes it off hold. */
  async swap(): Promise<void> {
    (await holdAndAccept(this.#desktop.bus, (this.other ?? this.current)?.line)).match({
      Ok: () => undefined,
      Err: (error) => (this.problem = `The call stays on hold: ${error.message}`),
    });
  }

  async hangup(call: Call): Promise<void> {
    this.#following = hungUp(this.#following, call);
    (await hangup(this.#desktop.bus, call)).match({
      Ok: () => undefined,
      Err: (error) => (this.problem = `The call did not hang up: ${error.message}`),
    });
  }

  async tone(call: Call, digit: string): Promise<void> {
    await sendTones(this.#desktop.bus, call, digit);
  }

  async toggleSpeaker(): Promise<void> {
    await this.#switch("Speaker", putOnSpeaker, !this.speaker);
  }

  async toggleMute(): Promise<void> {
    await this.#switch("Microphone", muteCall, !this.muted);
  }

  /** Starts or ends the recording of `call`. Its own `recording` tells that it runs. */
  async toggleRecording(call: Call): Promise<void> {
    (await recordImsCall(this.#desktop.bus, call, call.recording !== true)).match({
      Ok: () => undefined,
      Err: (error) =>
        (this.problem = `The recording did not ${call.recording === true ? "stop" : "start"}: ${error.message}`),
    });
  }

  async #switch(what: string, put: typeof putOnSpeaker, on: boolean): Promise<void> {
    const call = this.current;
    if (call === undefined) {
      return;
    }
    (await put(this.#desktop, call, { sound: this.#sound, modem: this.#modemSwitches }, on)).match({
      Ok: (switched) => {
        const { sound, modem } = switched({ sound: this.#sound, modem: this.#modemSwitches });
        this.#sound = sound;
        this.#modemSwitches = modem;
      },
      Err: (error) => void (this.problem = `${what}: ${error}`),
    });
  }
}
