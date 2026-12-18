/**
 * Safe recursive-descent arithmetic evaluator (no eval/Function).
 * Supports +, -, *, /, %, **, parentheses, decimals, and unary +/-.
 */
export function evaluateMathExpression(rawInput: string): number | null {
  const normalized = rawInput
    .replace(/^(please\s+)?(calculate|calc|compute|what's|what is)\s*/i, "")
    .replace(/[x×]/gi, "*")
    .replace(/÷/g, "/")
    .replace(/\^/g, "**")
    .replace(/,/g, "")
    .trim();

  if (
    !normalized ||
    !/^[\d\s+\-*/().%]+$/.test(normalized) ||
    !/\d/.test(normalized) ||
    !/[+\-*/%]/.test(normalized)
  ) {
    return null;
  }

  let pos = 0;
  const str = normalized;

  const skipWs = () => {
    while (pos < str.length && /\s/.test(str[pos])) pos++;
  };

  const parseExpression = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      const ch = str[pos];
      if (ch === "+" || ch === "-") {
        pos++;
        const right = parseTerm();
        left = ch === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      if (str[pos] === "*" && str[pos + 1] !== "*") {
        pos++;
        left *= parsePower();
      } else if (str[pos] === "/") {
        pos++;
        left /= parsePower();
      } else if (str[pos] === "%") {
        pos++;
        left %= parsePower();
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (str[pos] === "*" && str[pos + 1] === "*") {
      pos += 2;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (str[pos] === "+") {
      pos++;
      return parseUnary();
    }
    if (str[pos] === "-") {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (str[pos] === "(") {
      pos++;
      const val = parseExpression();
      skipWs();
      if (str[pos] !== ")") throw new Error("Unmatched parenthesis");
      pos++;
      return val;
    }
    const start = pos;
    let seenDot = false;
    while (pos < str.length && (/\d/.test(str[pos]) || (str[pos] === "." && !seenDot))) {
      if (str[pos] === ".") seenDot = true;
      pos++;
    }
    if (pos === start) throw new Error("Unexpected token");
    const num = Number(str.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("Invalid number");
    return num;
  };

  try {
    const result = parseExpression();
    skipWs();
    if (pos !== str.length || !Number.isFinite(result)) return null;
    return Math.round(result * 1e6) / 1e6;
  } catch {
    return null;
  }
}
