/** Um pedaco da formula: numero, referencia, etiqueta N("...") ou operador. */
const TOKEN =
  /\s*(?:(\d+(?:\.\d+)?|\.\d+)|N\(\s*("(?:[^"]|"")*")\s*\)|(\$?[A-Z]{1,3}\$?\d+)|([-+*/()]))/iy;

type Token =
  | { kind: "number"; value: number }
  | { kind: "ref"; ref: string }
  | { kind: "op"; op: string };

function tokenize(formula: string): Token[] | null {
  const text = formula.trim().replace(/^=/, "").trim();
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  let at = 0;
  while (at < text.length) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(text);
    if (!m) return null;
    if (m[1] !== undefined) tokens.push({ kind: "number", value: Number(m[1]) });
    // N() de texto vale zero: e so a etiqueta de uma parcela.
    else if (m[2] !== undefined) tokens.push({ kind: "number", value: 0 });
    else if (m[3] !== undefined) {
      tokens.push({ kind: "ref", ref: m[3].replace(/\$/g, "").toUpperCase() });
    } else tokens.push({ kind: "op", op: m[4] });
    at = TOKEN.lastIndex;
  }
  return tokens;
}

/**
 * Faz a conta de uma formula de aritmetica simples: numeros, referencias a
 * celulas da mesma folha, + - * / e parenteses, mais as etiquetas N("...").
 *
 * Nao e um motor do Excel nem quer ser. Tudo o que nao conhece (SUM, outra
 * folha, percentagens) e tudo o que nao tem valor devolve null, e quem chama
 * deixa a celula como estava: um saldo antigo e mau, um inventado e pior.
 */
export function evaluateFormula(
  formula: string,
  lookup: (ref: string) => number | null
): number | null {
  const tokens = tokenize(formula);
  if (tokens === null) return null;
  let i = 0;

  const isOp = (...ops: string[]): string | null => {
    const t = tokens[i];
    return t !== undefined && t.kind === "op" && ops.includes(t.op) ? t.op : null;
  };

  // NaN e o "nao sei" ca dentro: atravessa as contas sem um if em cada uma.
  function factor(): number {
    const sign = isOp("+", "-");
    if (sign) {
      i += 1;
      return sign === "-" ? -factor() : factor();
    }
    if (isOp("(")) {
      i += 1;
      const inner = sum();
      if (!isOp(")")) return NaN;
      i += 1;
      return inner;
    }
    const t = tokens[i];
    i += 1;
    if (t === undefined || t.kind === "op") return NaN;
    if (t.kind === "number") return t.value;
    return lookup(t.ref) ?? NaN;
  }

  function product(): number {
    let total = factor();
    for (let op = isOp("*", "/"); op; op = isOp("*", "/")) {
      i += 1;
      const next = factor();
      total = op === "*" ? total * next : total / next;
    }
    return total;
  }

  function sum(): number {
    let total = product();
    for (let op = isOp("+", "-"); op; op = isOp("+", "-")) {
      i += 1;
      const next = product();
      total = op === "+" ? total + next : total - next;
    }
    return total;
  }

  const result = sum();
  return i === tokens.length && Number.isFinite(result) ? result : null;
}
