// iio-sensor-proxy on a fake bus, for the tests of rotation.

import { Err, Ok } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { type DbusMatch, Listened, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { sleep } from "@domicile-svelte/svelte";

const PROXY = "net.hadess.SensorProxy";

/** Resolves once what a test started has run. */
export const settle = (): Promise<void> => sleep(5);

export class SensorBus {
  /** The calls made, by member. */
  readonly calls: string[] = [];
  /** Whether a claim is refused. */
  refuses = false;
  /** Whether a release waits for `letGo`. */
  holds = false;
  claimed = false;
  readonly #held: (() => void)[] = [];
  readonly #watches = new Set<(body: unknown[]) => void>();

  constructor(
    private position = "normal",
    private readonly sensor = true,
  ) {}

  readonly dbus = {
    call: async ({ member }: { member: string }) => {
      this.calls.push(member);
      if (member === "ClaimAccelerometer") {
        if (this.refuses) return Err({ kind: SystemErrorKind.Dbus, message: "refused" });
        this.claimed = true;
      } else if (member === "ReleaseAccelerometer") {
        if (this.holds) await new Promise<void>((resolve) => this.#held.push(resolve));
        this.claimed = false;
      }
      return Ok({ signature: "", body: member === "GetAll" ? [this.#properties()] : [] });
    },
    match: async ({ member = "", path = "", interface: name = "" }: DbusMatch) => {
      let stop = () => undefined as void;
      const items = new ReadableStream({
        start: (controller) => {
          if (member !== "PropertiesChanged") return;
          const push = (body: unknown[]) =>
            controller.enqueue(
              Listened.Heard({ sender: PROXY, path, interface: name, member, signature: "sa{sv}as", body }),
            );
          this.#watches.add(push);
          stop = () => {
            if (this.#watches.delete(push)) controller.close();
          };
        },
      });
      return Ok({ items, stop: () => stop(), ended: new Promise(() => undefined) });
    },
  } as unknown as Dbus;

  #properties() {
    return {
      HasAccelerometer: { signature: "b", value: this.sensor },
      AccelerometerOrientation: { signature: "s", value: this.position },
    };
  }

  /** The phone is turned; the service tells only a client that claimed the sensor. */
  turn(position: string): void {
    this.position = position;
    if (this.claimed) {
      const changed = { AccelerometerOrientation: { signature: "s", value: position } };
      this.#watches.forEach((push) => push([PROXY, changed, []]));
    }
  }

  /** Lets the releases that wait answer. */
  letGo(): void {
    this.#held.splice(0).forEach((each) => each());
  }
}
