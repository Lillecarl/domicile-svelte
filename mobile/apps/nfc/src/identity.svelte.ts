/** The ID document read's state: which step it is at and what it read. */
import type { Document, Emrtd, Mrz } from "./emrtd";
import { identify, type IdOutcome, readWith } from "./identify";

export enum Step {
  Idle = "idle",
  /** The camera is open for a photo of the card's front. */
  Framing = "framing",
  Finding = "finding",
  /** The plugin waits for the card on the reader and reads it. */
  Holding = "holding",
  Done = "done",
  Failed = "failed",
}

export class Identity {
  step = $state(Step.Idle);
  cans = $state.raw<readonly string[]>([]);
  /** The typed MRZ a read waits with; shown on the phone only. */
  mrz = $state.raw<Mrz>();
  document = $state.raw<Document>();
  problem = $state<string>();
  /** Whether a call to the plugin is out: it may hold the reader until it answers, stopped or not. */
  pending = $state(false);

  readonly #emrtd: Emrtd;
  /** Which read is current: a stop and a new photo end the one before. */
  #read = 0;
  #out = 0;

  constructor(emrtd: Emrtd) {
    this.#emrtd = emrtd;
  }

  get active(): boolean {
    return this.step !== Step.Idle;
  }

  frame(): void {
    this.#read += 1;
    this.cans = [];
    this.mrz = undefined;
    this.document = undefined;
    this.problem = undefined;
    this.step = Step.Framing;
  }

  /**
   * Back to the start. A ReadDocument in flight has no cancel: the plugin
   * keeps the reader until its poll ends, and its answer is dropped.
   */
  stop(): void {
    this.#read += 1;
    this.step = Step.Idle;
  }

  photographed(photo: Uint8Array): Promise<void> {
    return this.#run(Step.Finding, (current) =>
      identify(this.#emrtd, photo, {
        stopped: () => !current(),
        found: (cans) => {
          this.cans = cans;
          this.step = Step.Holding;
        },
      }),
    );
  }

  /** Open the chip with a CAN typed by hand, for a camera that can't read it. */
  typed(can: string): Promise<void> {
    this.cans = [can];
    this.mrz = undefined;
    this.document = undefined;
    return this.#run(Step.Holding, (current) =>
      readWith(this.#emrtd, { kind: "can", cans: [can] }, { stopped: () => !current() }),
    );
  }

  /** Open the chip with typed MRZ details: passports and cards without a CAN. */
  typedMrz(mrz: Mrz): Promise<void> {
    this.cans = [];
    this.mrz = mrz;
    this.document = undefined;
    return this.#run(Step.Holding, (current) =>
      readWith(this.#emrtd, { kind: "mrz", mrz }, { stopped: () => !current() }),
    );
  }

  async #run(first: Step, work: (current: () => boolean) => Promise<IdOutcome>): Promise<void> {
    const mine = ++this.#read;
    const current = () => mine === this.#read;
    this.problem = undefined;
    this.step = first;
    this.#out += 1;
    this.pending = true;
    const outcome = await work(current).finally(() => {
      this.#out -= 1;
      this.pending = this.#out > 0;
    });
    if (!current()) return;
    switch (outcome.kind) {
      case "read":
        this.document = outcome.document;
        this.step = Step.Done;
        break;
      case "no-can":
        this.problem = "No CAN on that photo. Fill the frame with the card's front and hold it still.";
        this.step = Step.Framing;
        break;
      case "failed":
        this.problem = outcome.problem;
        this.step = Step.Failed;
        break;
      case "stopped":
        break;
    }
  }
}
