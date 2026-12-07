/** What `around` walks: an element's parent and its parent's children. */
export interface Tree {
  readonly parentElement: Tree | null;
  readonly children: ArrayLike<Tree>;
}

/**
 * Everything in the document beside `keep` and its ancestors: what makes the
 * rest of the page inert while `keep` stays live.
 */
export const around = <T extends Tree>(keep: T): T[] => {
  const others: T[] = [];
  for (let node: Tree = keep; node.parentElement !== null; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling !== node) {
        others.push(sibling as T);
      }
    }
  }
  return others;
};

/**
 * Makes everything but `keep` inert until the returned undo runs, and what
 * is added beside it later too. Nothing inert can take the focus, not even
 * from the shell's own script. An element inert for its own reasons stays so.
 */
export const holdApart = (keep: HTMLElement): (() => void) => {
  const held = new Set<HTMLElement>();
  const apply = () => {
    for (const other of around(keep)) {
      if (other instanceof HTMLElement && !other.inert) {
        other.inert = true;
        held.add(other);
      }
    }
  };
  apply();
  const observer = new MutationObserver(apply);
  for (let node = keep.parentElement; node !== null; node = node.parentElement) {
    observer.observe(node, { childList: true });
  }
  return () => {
    observer.disconnect();
    for (const other of held) {
      other.inert = false;
    }
  };
};
