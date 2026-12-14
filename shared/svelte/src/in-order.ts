/**
 * Runs async steps one after another, in the order they come. A step that
 * fails rejects only its own answer: the steps after it still run. A bare
 * `tail = tail.then(step)` chain stays rejected after one failure and skips
 * every step after it, silently.
 */
export class InOrder {
  #tail: Promise<unknown> = Promise.resolve();

  run<T>(step: () => Promise<T>): Promise<T> {
    const turn = this.#tail.then(step);
    this.#tail = turn.catch(() => undefined);
    return turn;
  }
}
