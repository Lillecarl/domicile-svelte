/** The app's state: the current scan's phase and what it read. */
import type { Card } from "./card";
import type { Reader, Tag } from "./reader";
import { scan } from "./scan";

export enum Phase {
  Idle = "idle",
  Waiting = "waiting",
  Reading = "reading",
  Done = "done",
  Failed = "failed",
}

export class Scanner {
  phase = $state(Phase.Idle);
  tag = $state.raw<Tag>();
  card = $state.raw<Card>();
  problem = $state<string>();

  readonly #reader: Reader;
  /** Which scan is current: a stop and a new scan end the one before. */
  #scan = 0;

  constructor(reader: Reader) {
    this.#reader = reader;
  }

  get scanning(): boolean {
    return this.phase === Phase.Waiting || this.phase === Phase.Reading;
  }

  stop(): void {
    this.#scan += 1;
    if (this.scanning) this.phase = Phase.Idle;
  }

  async scan(): Promise<void> {
    const mine = ++this.#scan;
    const current = () => mine === this.#scan;
    this.tag = undefined;
    this.card = undefined;
    this.problem = undefined;
    this.phase = Phase.Waiting;
    const outcome = await scan(this.#reader, {
      stopped: () => !current(),
      found: (tag) => {
        this.tag = tag;
        this.phase = Phase.Reading;
      },
    });
    if (!current()) return;
    if (outcome.kind === "done") {
      this.card = outcome.card;
      this.phase = Phase.Done;
    } else if (outcome.kind === "failed") {
      this.problem = outcome.problem;
      this.phase = Phase.Failed;
    }
  }
}
