// `pw-dump --monitor` writes one JSON array per batch of changes, back to back
// with no separator a parser could split on. This finds where each top-level
// value ends by counting brackets outside strings.

/** Text read so far, and where the scan stopped in it. */
export type Pending = { text: string; depth: number; inString: boolean; escaped: boolean; scanned: number };

export const nothingPending: Pending = { text: "", depth: 0, inString: false, escaped: false, scanned: 0 };

/** The complete top-level JSON texts in `pending` plus `chunk`, and what is left over. */
export const split = (pending: Pending, chunk: string): { values: string[]; pending: Pending } => {
  const text = pending.text + chunk;
  let { depth, inString, escaped } = pending;
  let start = 0;
  const values: string[] = [];
  for (let at = pending.scanned; at < text.length; at++) {
    const char = text[at];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "[" || char === "{") {
      depth++;
    } else if (char === "]" || char === "}") {
      depth--;
      if (depth === 0) {
        values.push(text.slice(start, at + 1).trim());
        start = at + 1;
      }
    } else if (depth === 0 && char.trim() === "") {
      start = at + 1;
    }
  }
  const rest = text.slice(start);
  return { values, pending: { text: rest, depth, inString, escaped, scanned: rest.length } };
};
