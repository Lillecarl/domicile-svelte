/**
 * Runs steps in the order they come. A step that waits for something, as a
 * rearrangement waits for its stills, holds every step after it, so a key
 * pressed later never lands first. With nothing waiting, a step runs at once.
 */
export class Serial {
  #waiting = 0;
  #tail: Promise<void> = Promise.resolve();
  readonly #failed: (error: unknown) => void;

  constructor(failed: (error: unknown) => void) {
    this.#failed = failed;
  }

  /** Whether a step waits. */
  get busy(): boolean {
    return this.#waiting > 0;
  }

  /** Runs `step` now, or after the steps that wait. A step that throws is reported either way, never thrown to the caller. */
  run(step: () => void): void {
    if (this.#waiting === 0) {
      try {
        step();
      } catch (error) {
        this.#failed(error);
      }
      return;
    }
    void this.after(() => undefined, step);
  }

  /**
   * Runs `step` once `prepare` has finished, after the steps that wait;
   * resolves once `step` ran. `prepare` only helps, as a still eases a
   * rearrangement: one that fails is reported and `step` runs anyway, or the
   * key that asked would do nothing.
   */
  after(prepare: () => Promise<void> | void, step: () => void): Promise<void> {
    this.#waiting += 1;
    const turn = this.#tail
      .then(prepare)
      .catch(this.#failed)
      .then(step)
      .catch(this.#failed)
      .finally(() => {
        this.#waiting -= 1;
      });
    this.#tail = turn;
    return turn;
  }
}
