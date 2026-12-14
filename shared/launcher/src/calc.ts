const FUNCTIONS: ReadonlyMap<string, (x: number) => number> = new Map(
  Object.entries({
    sqrt: Math.sqrt,
    abs: Math.abs,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    ln: Math.log,
    log: Math.log10,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
  }),
);

const CONSTANTS: ReadonlyMap<string, number> = new Map([
  ["pi", Math.PI],
  ["π", Math.PI],
  ["e", Math.E],
]);

type Token = { kind: "number"; value: number } | { kind: "name"; value: string } | { kind: "op"; value: string };

const tokensOf = (text: string): Token[] | undefined => {
  const tokens: Token[] = [];
  const pattern = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|([a-zπ]+)|(\*\*|[-+*/%^()×÷−]))/gy;
  let at = 0;
  while (at < text.length) {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    if (found === null) {
      return text.slice(at).trim() === "" ? tokens : undefined;
    }
    at = pattern.lastIndex;
    const [, number, name, op] = found;
    if (number !== undefined) {
      tokens.push({ kind: "number", value: Number(number) });
    } else if (name !== undefined) {
      tokens.push({ kind: "name", value: name });
    } else if (op !== undefined) {
      const plain = { "**": "^", "×": "*", "÷": "/", "−": "-" }[op] ?? op;
      tokens.push({ kind: "op", value: plain });
    }
  }
  return tokens;
};

/**
 * The value of an arithmetic expression such as `2*(3+4)^2`, `sqrt 2` or
 * `10 % 3`; undefined for anything else. A lone number or constant is no
 * sum, so a search for "42" or "e" finds only apps.
 */
export const evaluate = (query: string): number | undefined => {
  const tokens = tokensOf(query.trim().toLowerCase());
  const isSum = (token: Token) => token.kind === "op" || (token.kind === "name" && FUNCTIONS.has(token.value));
  if (tokens === undefined || !tokens.some(isSum)) {
    return undefined;
  }
  let at = 0;
  const peek = () => tokens[at];
  const isOp = (value: string) => {
    const token = peek();
    return token?.kind === "op" && token.value === value;
  };

  // sum := product (("+" | "-") product)*
  const sum = (): number => {
    let value = product();
    while (isOp("+") || isOp("-")) {
      const op = tokens[at++]?.value;
      const right = product();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  };
  // product := unary (("*" | "/" | "%") unary)*
  const product = (): number => {
    let value = unary();
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = tokens[at++]?.value;
      const right = unary();
      value = op === "*" ? value * right : op === "/" ? value / right : value % right;
    }
    return value;
  };
  // unary := ("-" | "+") unary | power; so -2^2 is -4.
  const unary = (): number => {
    if (isOp("-")) {
      at++;
      return -unary();
    }
    if (isOp("+")) {
      at++;
      return unary();
    }
    return power();
  };
  // power := atom ("^" unary)?, right-associative.
  const power = (): number => {
    const base = atom();
    if (isOp("^")) {
      at++;
      return base ** unary();
    }
    return base;
  };
  const atom = (): number => {
    const token = tokens[at++];
    if (token === undefined) {
      throw new Error("end");
    }
    if (token.kind === "number") {
      return token.value;
    }
    if (token.kind === "op" && token.value === "(") {
      const value = sum();
      if (!isOp(")")) {
        throw new Error("no )");
      }
      at++;
      return value;
    }
    if (token.kind === "name") {
      const constant = CONSTANTS.get(token.value);
      if (constant !== undefined) {
        return constant;
      }
      const apply = FUNCTIONS.get(token.value);
      if (apply !== undefined) {
        return apply(power());
      }
    }
    throw new Error(`unexpected ${token.value}`);
  };

  try {
    const value = sum();
    return at === tokens.length && Number.isFinite(value) ? value : undefined;
  } catch {
    // Text that does not parse is not a calculation.
    return undefined;
  }
};

/** `value` to 12 significant digits, so 0.1+0.2 shows as 0.3. */
export const shown = (value: number): string => String(Number(value.toPrecision(12)));
