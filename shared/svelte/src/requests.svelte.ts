import type { Result } from "@cprussin/option-result";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { failed } from "./failure";

/**
 * Requests a panel makes, by key: which are on their way, and why the last of
 * each failed. A request that fails shows where it was asked; a new one under
 * the same key clears that.
 */
export class Requests<E extends NonNullable<unknown>> {
  readonly #pending = new SvelteSet<string>();
  readonly #failed = new SvelteMap<string, E>();

  /** Run `request` under `key`, unless one under it is still on its way. */
  run(key: string, request: () => Promise<Result<NonNullable<unknown>, E>>): void {
    if (this.#pending.has(key)) {
      return;
    }
    this.#pending.add(key);
    this.#failed.delete(key);
    request()
      .then((result) =>
        result.match({
          Ok: () => undefined,
          Err: (error) => {
            this.#failed.set(key, error);
          },
        }),
      )
      .catch(failed("[requests]", key))
      .finally(() => this.#pending.delete(key));
  }

  pending(key: string): boolean {
    return this.#pending.has(key);
  }

  failed(key: string): E | undefined {
    return this.#failed.get(key);
  }
}
