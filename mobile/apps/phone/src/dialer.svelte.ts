/**
 * The app's state: the modem and its calls, the call log and the contacts.
 * Each call is followed from when it shows until it ends, then logged and
 * dropped from ModemManager. Call audio follows the calls the modem carries;
 * imsd plays and records its calls through PipeWire itself.
 */
import type { Result } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { tapFeedback } from "@domicile-svelte/screen-keyboard/feedback";
import {
  accept,
  appendCalls,
  AudioMode,
  type Call,
  callKey,
  CallLine,
  type CallRecord,
  CallState,
  type Contact,
  contactFor,
  dial,
  enableSpeaker,
  type Ended,
  follow,
  type Following,
  forgetEnded,
  hangup,
  hungUp,
  isLive,
  type LineSnapshot,
  lineFor,
  loadContacts,
  type LogFiles,
  type Modem,
  type ModemBus,
  muteMic,
  selectMode,
  sendTones,
  watchCallLog,
  watchLine,
} from "@domicile-svelte/modem";
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { InOrder, Timers, failed } from "@domicile-svelte/svelte";

export type DialerDesktop = {
  bus: ModemBus;
  files: LogFiles & Pick<Files, "readDir" | "watch">;
};

/** How long a call that ended stays on screen, in ms. */
const ENDED_SHOWN = 2000;

/** Calls that need the sound card in call mode: the modem's, but one still ringing in. */
const needsAudio = (call: Call) => call.line === CallLine.Modem && isLive(call) && call.state !== CallState.RingingIn;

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
  /** Ended calls that are not in the log yet. */
  #unlogged: readonly CallRecord[] = [];
  #following: Following = new Map();
  readonly #snapshots = new InOrder();
  #audio = false;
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
    return () => {
      stopLog();
      stopLine();
    };
  }

  async #take({ modem, calls, ims }: LineSnapshot): Promise<void> {
    const locked = ims === undefined;
    this.modem = modem;
    this.ims = ims ?? this.ims;
    this.calls = [...calls];
    const { following, ended } = follow(this.#following, calls, new Date());
    this.#following = following;
    const shown = this.calls.find(isLive);
    this.answeredAt = shown === undefined ? undefined : following.get(callKey(shown))?.answeredAt;
    if (!locked) {
      await this.#route();
    }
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
