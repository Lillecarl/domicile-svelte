/**
 * The app's state: the modem and its calls, the call log and the contacts.
 * Each call is followed from when it shows until it ends, then logged and
 * dropped from ModemManager. Call audio follows the calls: callaudiod moves
 * the card for the modem's, and the card's profile moves for imsd's, which
 * imsd plays and records through PipeWire itself.
 */
import { Err, type Result } from "@cprussin/option-result";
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
import type { Asked } from "@domicile-desktop/system-audio/asked";
import type { Audio, AudioDevice } from "@domicile-desktop/system-audio/audio";
import { AudioError, AudioErrorKind } from "@domicile-desktop/system-audio/audio-error";
import type { SoundServer } from "@domicile-desktop/system-audio/sound-server";
import { InOrder, Timers, failed } from "@domicile-svelte/svelte";

import { type CallRoute, callRoute } from "./call-route";

export type CallSound = Pick<SoundServer, "watch" | "setProfile" | "setMuted">;

export type DialerDesktop = {
  bus: ModemBus;
  files: LogFiles & Pick<Files, "readDir" | "watch">;
  sound: CallSound;
};

const audioProblem = (error: AudioError) =>
  error.kind === AudioErrorKind.Refused ? error.message : `${AudioErrorKind[error.kind]}`;

const microphoneOf = (audio: Audio | undefined): AudioDevice | undefined =>
  audio?.inputs.find((input) => input.default && !input.monitor);

/** How long a call that ended stays on screen, in ms. */
const ENDED_SHOWN = 2000;

/** Calls on `line` that need call audio: all live ones, but one still ringing in. */
const needsAudio = (line: CallLine) => (call: Call) =>
  call.line === line && isLive(call) && call.state !== CallState.RingingIn;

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
  /** Whether callaudiod holds the card in call mode. */
  #modemAudio = false;
  /** Whether an imsd call holds the card, and the profiles it moves between. */
  #imsAudio = false;
  #imsRoute: CallRoute | undefined;
  /** The sound server's state, once it has said it. */
  #sound: Audio | undefined;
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
      this.#snapshots.run(() => this.#route()).catch(failed("[call] sound"));
    });
    return () => {
      stopLog();
      stopLine();
      stopSound();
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

  /** Route the sound card for the calls that need it, and back after. */
  async #route(): Promise<void> {
    await this.#routeModem();
    await this.#routeIms();
    if (!this.#modemAudio && !this.#imsAudio) {
      this.speaker = false;
      this.muted = false;
    }
  }

  async #routeModem(): Promise<void> {
    const wanted = this.calls.some(needsAudio(CallLine.Modem));
    if (wanted === this.#modemAudio) {
      return;
    }
    this.#modemAudio = wanted;
    const selected = await selectMode(this.#desktop.bus, wanted ? AudioMode.Call : AudioMode.Default);
    selected.match({ Ok: () => undefined, Err: (error) => (this.problem = `Call audio: ${error.message}`) });
  }

  /** An imsd call plays on the earpiece, and the card goes back to its profile after. */
  async #routeIms(): Promise<void> {
    const wanted = this.calls.some(needsAudio(CallLine.Ims));
    // Before the sound server's first state there is no card to read; its watch routes again.
    if (wanted === this.#imsAudio || this.#sound === undefined) {
      return;
    }
    this.#imsAudio = wanted;
    if (wanted) {
      this.#imsRoute = callRoute(this.#sound);
      if (this.#imsRoute !== undefined) {
        this.#settle(await this.#useProfile((route) => route.earpiece), "Call audio");
      }
      return;
    }
    // Unmuted first: WirePlumber keeps a source's mute by name, so a mute the switch skips outlives the call.
    if (this.muted) {
      this.#settle(await this.#muteMicrophone(false), "Microphone");
    }
    const route = this.#imsRoute;
    this.#imsRoute = undefined;
    if (route !== undefined) {
      this.#settle(await this.#desktop.sound.setProfile(route.card, route.before), "Call audio");
    }
  }

  #useProfile(pick: (route: CallRoute) => string): Promise<Result<Asked, AudioError>> {
    const route = this.#imsRoute;
    return route === undefined
      ? Promise.resolve(Err(AudioError.Refused("this phone has no earpiece to switch from")))
      : this.#desktop.sound.setProfile(route.card, pick(route));
  }

  #muteMicrophone(mute: boolean): Promise<Result<Asked, AudioError>> {
    const microphone = microphoneOf(this.#sound);
    return microphone === undefined
      ? Promise.resolve(Err(AudioError.Refused("there is no microphone")))
      : this.#desktop.sound.setMuted(microphone.id, mute);
  }

  #settle(result: Result<Asked, AudioError>, what: string, then?: () => void): void {
    result.match({
      Ok: () => then?.(),
      Err: (error) => void (this.problem = `${what}: ${audioProblem(error)}`),
    });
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
    if (this.current?.line === CallLine.Ims) {
      const picked = await this.#useProfile((route) => (on ? route.speaker : route.earpiece));
      this.#settle(picked, "Speaker", () => (this.speaker = on));
      return;
    }
    (await enableSpeaker(this.#desktop.bus, on)).match({
      Ok: () => void (this.speaker = on),
      Err: (error) => void (this.problem = `Speaker: ${error.message}`),
    });
  }

  async toggleMute(): Promise<void> {
    const mute = !this.muted;
    if (this.current?.line === CallLine.Ims) {
      this.#settle(await this.#muteMicrophone(mute), "Microphone", () => (this.muted = mute));
      return;
    }
    (await muteMic(this.#desktop.bus, mute)).match({
      Ok: () => void (this.muted = mute),
      Err: (error) => void (this.problem = `Microphone: ${error.message}`),
    });
  }
}
