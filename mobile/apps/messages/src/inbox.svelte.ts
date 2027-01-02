/**
 * The app's state: the modem, the message log and the contacts. Texts that
 * come in move into the log from the modem, or from where the phone's shell
 * kept them while this app was closed; texts that go out are logged first,
 * then sent.
 */
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import {
  type Contact,
  contactFor,
  conversations,
  deleteText,
  isReceived,
  loadContacts,
  loadMessages,
  type LogFiles,
  type Message,
  messagesOf,
  MessageState,
  missingFrom,
  type Modem,
  type ModemBus,
  type ModemSnapshot,
  readAll,
  saveMessages,
  sendText,
  settled,
  updated,
  watchModem,
  watchReceived,
} from "@domicile-svelte/modem";
import { InOrder, failed } from "@domicile-svelte/svelte";

export type InboxDesktop = {
  bus: ModemBus;
  files: LogFiles & Pick<Files, "readDir" | "watch">;
};

export class Inbox {
  modem = $state<Modem>();
  /** Whether ModemManager has answered once: until then there is no telling. */
  heard = $state(false);
  /** What went wrong last, to show; undefined while all is well. */
  problem = $state<string>();

  dismissProblem(): void {
    this.problem = undefined;
  }

  log = $state.raw<Message[]>([]);
  contacts = $state.raw<Contact[]>([]);
  /** Whether the log was read: the app writes it only then. */
  loaded = $state(false);

  readonly conversations = $derived(conversations(this.log));

  #desktop: InboxDesktop;
  #ready: Promise<boolean>;
  /** Whether the last write of the log reached the disk. */
  #onDisk = true;
  readonly #writes = new InOrder();
  // Snapshots apart from writes: a snapshot waits on its own writes.
  readonly #snapshots = new InOrder();

  constructor(desktop: InboxDesktop) {
    this.#desktop = desktop;
    this.#ready = this.#load();
  }

  async #load(): Promise<boolean> {
    const [log, contacts] = await Promise.all([loadMessages(this.#desktop.files), loadContacts(this.#desktop.files)]);
    this.contacts = contacts;
    return log.match({
      Ok: (entries) => {
        this.log = settled(entries);
        this.loaded = true;
        return true;
      },
      Err: (error) => {
        this.problem = `The message log can't be read: ${error.message}`;
        return false;
      },
    });
  }

  /** Watch the modem, and what the shell kept, until the answer is called. */
  start(): () => void {
    const stopReceived = watchReceived(this.#desktop.files, (kept) =>
      kept.match({
        Ok: (messages) => {
          this.#snapshots.run(() => this.#keep(messages)).catch(failed("[message] kept texts"));
        },
        // Locked, or half written: the watch reads it again.
        Err: () => undefined,
      }),
    );
    const stopModem = watchModem(this.#desktop.bus, (snapshot) =>
      snapshot.match({
        Ok: (read) => {
          this.heard = true;
          if (this.problem?.startsWith("ModemManager:") === true) {
            this.problem = undefined;
          }
          this.#snapshots.run(() => this.#take(read)).catch(failed("[message] snapshot"));
        },
        Err: (error) => {
          this.heard = true;
          this.modem = undefined;
          this.problem = `ModemManager: ${error.message}`;
        },
      }),
    );
    return () => {
      stopReceived();
      stopModem();
    };
  }

  /** Whether the log on disk has every one of `messages` now. */
  async #keep(messages: readonly Message[]): Promise<boolean> {
    if (!(await this.#ready)) {
      return false;
    }
    const added = missingFrom(this.log, messages);
    if (added.length === 0 && this.#onDisk) {
      return true;
    }
    this.log = [...this.log, ...added];
    return this.#save();
  }

  async #take({ modem, texts }: ModemSnapshot): Promise<void> {
    this.modem = modem;
    const received = texts.filter(isReceived);
    if (modem === undefined || received.length === 0) {
      return;
    }
    // Only a text the log holds on disk leaves the modem.
    if (await this.#keep(messagesOf(received, new Date()))) {
      await Promise.all(received.map(({ path }) => deleteText(this.#desktop.bus, modem.path, path)));
    }
  }

  async #save(): Promise<boolean> {
    this.#onDisk = await this.#writes
      .run(async () =>
        (await saveMessages(this.#desktop.files, $state.snapshot(this.log))).match({
          Ok: () => true,
          Err: (error) => {
            this.problem = `The message log can't be written: ${error.message}`;
            return false;
          },
        }),
      )
      .catch((error: unknown) => {
        this.problem = `The message log can't be written: ${String(error)}`;
        return false;
      });
    return this.#onDisk;
  }

  /** The contact's name for `number`, or the number. */
  nameOf(number: string): string {
    return contactFor(this.contacts, number)?.name ?? number;
  }

  /** Send `text` to `number`; the log shows it sending, then sent or failed. */
  async send(number: string, text: string): Promise<void> {
    if (!this.loaded) {
      return;
    }
    const id = `out:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    this.log = [
      ...this.log,
      { id, number, text, at: new Date().toISOString(), state: MessageState.Sending, read: true },
    ];
    await this.#save();
    await this.#deliver(id, number, text);
  }

  /** Send a failed text again. */
  async retry(id: string): Promise<void> {
    const message = this.log.find((each) => each.id === id);
    if (message === undefined || message.state !== MessageState.Failed) {
      return;
    }
    this.log = updated(this.log, id, { state: MessageState.Sending, at: new Date().toISOString() });
    await this.#deliver(id, message.number, message.text);
  }

  async #deliver(id: string, number: string, text: string): Promise<void> {
    const modem = this.modem;
    const sent = modem === undefined ? undefined : await sendText(this.#desktop.bus, modem.path, number, text);
    const ok = sent?.isOk() ?? false;
    if (!ok) {
      this.problem =
        sent === undefined ? "There is no modem." : sent.match({ Ok: () => "", Err: ({ message }) => message });
    }
    this.log = updated(this.log, id, { state: ok ? MessageState.Sent : MessageState.Failed });
    await this.#save();
  }

  /** Mark every text in conversation `key` read. */
  async markRead(key: string): Promise<void> {
    if ((this.conversations.find((each) => each.key === key)?.unread ?? 0) > 0) {
      this.log = readAll(this.log, key);
      await this.#save();
    }
  }
}
