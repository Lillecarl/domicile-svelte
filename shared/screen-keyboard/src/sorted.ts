/** The first place in sorted `keys` whose key is not before `prefix`: where the keys that start with it begin. */
export const firstFrom = (keys: readonly string[], prefix: string): number => {
  let low = 0;
  let high = keys.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((keys[middle] ?? "") < prefix) low = middle + 1;
    else high = middle;
  }
  return low;
};
