/**
 * A state that owes the outside world effects (focus a window, sleep the
 * screens). Folds append to `owed`; a payer runs them and drops what it ran.
 */
export interface Owing<O> {
  readonly owed: readonly O[];
}

/** `state` with `owed` added at the end. */
export const owe = <S extends Owing<unknown>>(state: S, ...owed: S["owed"]): S =>
  owed.length === 0 ? state : { ...state, owed: [...state.owed, ...owed] };

/**
 * `state` without the first `count` effects, the ones paid. By count, not by
 * value: a fold may map an entry to a new object, or owe an equal one twice.
 */
export const paid = <S extends Owing<unknown>>(state: S, count: number): S =>
  count === 0 ? state : { ...state, owed: state.owed.slice(count) };
