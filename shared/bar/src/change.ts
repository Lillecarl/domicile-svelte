/**
 * What a toast announces when a reading goes from `last` to `next`: nothing
 * for the first reading, for an unknown one, or when nothing changed.
 */
export const changeOf = <T>(last: T | undefined, next: T | undefined): { value: T } | undefined =>
  last === undefined || next === undefined || last === next ? undefined : { value: next };
