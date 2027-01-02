import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";
import { failed, watchService } from "@domicile-svelte/svelte";

/** Runs a command and gives what went wrong, if anything. */
export type Run = (argv: string[]) => Promise<string | undefined>;

/**
 * One of Android's system properties as the shell wants it: the only thing
 * that a user may set in Waydroid's container from outside. What reads it
 * there is croshome's.
 */
export class AndroidProperty {
  readonly #run: Run;
  readonly #name: string;
  #told: string | undefined;
  #wanted: string | undefined;
  #telling = false;

  /** `absent` is what Android takes a property for that nobody set. */
  constructor(run: Run, name: string, absent?: string) {
    this.#run = run;
    this.#name = name;
    this.#told = absent;
    this.#wanted = absent;
  }

  tell(value: string): void {
    this.#wanted = value;
    if (!this.#telling) {
      void this.#tellAll();
    }
  }

  // One command at a time, or an older value could land last.
  async #tellAll(): Promise<void> {
    this.#telling = true;
    while (this.#wanted !== undefined && this.#told !== this.#wanted) {
      const value = this.#wanted;
      this.#told = value;
      const report = failed(`[phone] ${this.#name} for Android`);
      await this.#run(["waydroid", "prop", "set", this.#name, value])
        .then((error) => (error === undefined ? undefined : report(error)))
        .catch(report);
    }
    this.#telling = false;
  }
}

/** How high the keyboard is over an Android app, in Android's pixels: no Wayland protocol says it. 0 while hidden. */
export const keyboardHeightOf = (run: Run) => new AndroidProperty(run, "waydroid.keyboard_height", "0");

const SESSION = "id.waydro.Session";
const BUS = "org.freedesktop.DBus";

/** Calls `onSession` with the bus name of each Waydroid session now and as it starts, and undefined while there is none. */
export const watchWaydroid = (
  dbus: Pick<Dbus, "call" | "match">,
  onSession: (session: string | undefined) => void,
): (() => void) =>
  watchService({
    dbus,
    bus: Bus.Session,
    sender: BUS,
    interface: BUS,
    relevant: ({ member, body: [name] }) => member === "NameOwnerChanged" && name === SESSION,
    read: async () =>
      (
        await dbus.call({
          bus: Bus.Session,
          destination: BUS,
          path: "/org/freedesktop/DBus",
          interface: BUS,
          member: "GetNameOwner",
          signature: "s",
          body: [SESSION],
        })
      ).match({
        Ok: ({ body: [owner] }) => (typeof owner === "string" ? owner : undefined),
        // Nobody has the name, which the bus answers with an error.
        Err: () => undefined,
      }),
    onValue: onSession,
    tag: "waydroid",
  });

/**
 * Tells Android the text size. Android forgets the property with its
 * container, and a stopped one takes none, so each session is told anew.
 */
export class AndroidText {
  readonly #run: Run;
  #session: string | undefined;
  #property: AndroidProperty | undefined;
  #scale: number | undefined;

  constructor(run: Run) {
    this.#run = run;
  }

  /** Waydroid's session is `name`, or there is none. */
  session(name: string | undefined): void {
    if (name !== this.#session) {
      this.#session = name;
      this.#property = name === undefined ? undefined : new AndroidProperty(this.#run, "waydroid.font_scale");
      this.#tell();
    }
  }

  /** Text is `scale` times its own size. */
  scale(scale: number): void {
    this.#scale = scale;
    this.#tell();
  }

  #tell(): void {
    if (this.#scale !== undefined) {
      this.#property?.tell(String(this.#scale));
    }
  }
}
