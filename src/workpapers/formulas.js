/**
 * Motor de fórmulas mínimo y seguro para Papeles de trabajo.
 *
 * Gramática soportada (sin `eval`, sin `Function`, lista blanca):
 *   =SUM(Detalle!C2:C5)   suma de un rango (misma hoja, misma columna)
 *   =B7-B8                operaciones + - * / entre celdas, literales y paréntesis
 *   =SUM(A1:A3)+B4*2      combinaciones de lo anterior
 *
 * Referencias de celda: `A1` o `Hoja!A1` (la hoja se normaliza a mayúsculas).
 * Todos los valores son centavos enteros (BigInt). Los literales se tratan como
 * racionales (p. ej. `2` = 2, `0.5` = 1/2) y el resultado final se redondea al
 * centavo entero más cercano (mitad alejándose de cero). Si una fórmula no
 * puede evaluarse, devuelve un error tipado en vez de lanzar.
 */

const SHEET_CELL = /^([A-Za-z_][A-Za-z0-9_]*!)?\$?([A-Za-z]+)\$?([0-9]+)$/;

function normalizeSheetName(name) {
  return String(name || "Resumen").trim().toUpperCase();
}

function normalizeCellRef(sheet, column, row) {
  return `${normalizeSheetName(sheet)}!${String(column).toUpperCase()}${Number(row)}`;
}

/** Divide una referencia (`B7`, `Detalle!F2`) en hoja, columna y fila. */
function splitCellRef(text) {
  const match = SHEET_CELL.exec(String(text || "").trim());
  if (!match) return null;
  const sheet = match[1] ? match[1].slice(0, -1) : "Resumen";
  return { sheet: normalizeSheetName(sheet), column: match[2].toUpperCase(), row: Number(match[3]) };
}

function columnToNumber(column) {
  let value = 0;
  for (const character of String(column).toUpperCase()) value = value * 26 + (character.charCodeAt(0) - 64);
  return value;
}

function numberToColumn(number) {
  let value = Number(number);
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result || "A";
}

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x || 1n;
}

function rational(numerator, denominator = 1n) {
  if (denominator === 0n) return null;
  const sign = denominator < 0n ? -1n : 1n;
  const divisor = gcd(numerator, denominator);
  return { n: sign * numerator / divisor, d: sign * denominator / divisor };
}

function addRational(a, b) { return rational(a.n * b.d + b.n * a.d, a.d * b.d); }
function subtractRational(a, b) { return rational(a.n * b.d - b.n * a.d, a.d * b.d); }
function multiplyRational(a, b) { return rational(a.n * b.n, a.d * b.d); }
function divideRational(a, b) {
  if (b.n === 0n) return null;
  return rational(a.n * b.d, a.d * b.n);
}

function rationalToCents(value) {
  if (!value) return null;
  const { n, d } = value;
  const sign = n < 0n ? -1n : 1n;
  const absolute = n < 0n ? -n : n;
  const quotient = absolute / d;
  const remainder = absolute % d;
  const rounded = remainder * 2n >= d ? quotient + 1n : quotient;
  return (sign * rounded).toString();
}

function parseLiteral(text) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const fraction = match[2] || "";
  const numerator = BigInt(match[1] + fraction);
  const denominator = 10n ** BigInt(fraction.length);
  return rational(numerator, denominator);
}

function tokenize(formula) {
  const source = String(formula ?? "").trim();
  if (!source.startsWith("=")) return { ok: false, error: "formula_sin_igual" };
  const body = source.slice(1).trim();
  if (!body) return { ok: false, error: "formula_vacia" };
  const tokens = [];
  let index = 0;
  while (index < body.length) {
    const rest = body.slice(index);
    if (/^\s/.test(rest)) { index += 1; continue; }
    const operator = /^([+\-*/(),:])/.exec(rest);
    if (operator) { tokens.push({ type: "op", value: operator[1] }); index += 1; continue; }
    const func = /^([A-Za-z]+)\(/.exec(rest);
    if (func) { tokens.push({ type: "func", value: func[1].toUpperCase() }); tokens.push({ type: "op", value: "(" }); index += func[0].length; continue; }
    const range = /^([A-Za-z_][A-Za-z0-9_]*!)?\$?[A-Za-z]+\$?\d+:\$?[A-Za-z]+\$?\d+/.exec(rest);
    if (range) { tokens.push({ type: "range", value: range[0] }); index += range[0].length; continue; }
    const cell = /^([A-Za-z_][A-Za-z0-9_]*!)?\$?[A-Za-z]+\$?\d+/.exec(rest);
    if (cell) { tokens.push({ type: "cell", value: cell[0] }); index += cell[0].length; continue; }
    const number = /^\d+(?:\.\d+)?/.exec(rest);
    if (number) { tokens.push({ type: "number", value: number[0] }); index += number[0].length; continue; }
    return { ok: false, error: "formula_no_valida" };
  }
  return { ok: true, tokens };
}

function parseCellRef(text) {
  const parts = splitCellRef(text);
  if (!parts) return null;
  return normalizeCellRef(parts.sheet, parts.column, parts.row);
}

function parseRangeRef(text) {
  const [startText, endText] = String(text || "").split(":");
  const start = splitCellRef(startText);
  const endRaw = splitCellRef(endText);
  if (!start || !endRaw) return null;
  // El final de un rango hereda la hoja del inicio (`Detalle!C2:C3`).
  const end = /!/.test(endText) ? endRaw : { ...endRaw, sheet: start.sheet };
  if (start.sheet !== end.sheet) return null;
  const startColumn = columnToNumber(start.column);
  const endColumn = columnToNumber(end.column);
  if (startColumn !== endColumn || end.row < start.row) return null;
  const cells = [];
  for (let row = start.row; row <= end.row; row += 1) cells.push(`${start.sheet}!${numberToColumn(startColumn)}${row}`);
  return cells;
}

function evaluateWithCells(formula, cellValues) {
  const tokenized = tokenize(formula);
  if (!tokenized.ok) return { ok: false, error: tokenized.error };
  const tokens = tokenized.tokens;
  let position = 0;

  const peek = () => tokens[position];
  const consume = () => tokens[position++];

  function parseExpression() {
    let left = parseTerm();
    if (!left.ok) return left;
    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const operator = consume().value;
      const right = parseTerm();
      if (!right.ok) return right;
      left = { ok: true, value: operator === "+" ? addRational(left.value, right.value) : subtractRational(left.value, right.value) };
    }
    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    if (!left.ok) return left;
    while (peek()?.type === "op" && (peek().value === "*" || peek().value === "/")) {
      const operator = consume().value;
      const right = parseFactor();
      if (!right.ok) return right;
      if (operator === "*") left = { ok: true, value: multiplyRational(left.value, right.value) };
      else {
        const divided = divideRational(left.value, right.value);
        if (!divided) return { ok: false, error: "division_por_cero" };
        left = { ok: true, value: divided };
      }
    }
    return left;
  }

  function parseFactor() {
    const token = peek();
    if (!token) return { ok: false, error: "formula_no_valida" };
    if (token.type === "op" && token.value === "-") {
      consume();
      const operand = parseFactor();
      if (!operand.ok) return operand;
      return { ok: true, value: multiplyRational(operand.value, rational(-1n)) };
    }
    if (token.type === "op" && token.value === "(") {
      consume();
      const inner = parseExpression();
      if (!inner.ok) return inner;
      if (peek()?.type !== "op" || peek().value !== ")") return { ok: false, error: "formula_no_valida" };
      consume();
      return inner;
    }
    if (token.type === "func") {
      consume();
      if (token.value !== "SUM") return { ok: false, error: "funcion_no_permitida" };
      if (peek()?.type !== "op" || peek().value !== "(") return { ok: false, error: "formula_no_valida" };
      consume();
      const rangeToken = peek();
      if (!rangeToken || rangeToken.type !== "range") return { ok: false, error: "formula_no_valida" };
      consume();
      if (peek()?.type !== "op" || peek().value !== ")") return { ok: false, error: "formula_no_valida" };
      consume();
      const cells = parseRangeRef(rangeToken.value);
      if (!cells) return { ok: false, error: "rango_no_valido" };
      let sum = rational(0n);
      for (const cell of cells) {
        if (!Object.hasOwn(cellValues, cell)) return { ok: false, error: "referencia_desconocida", ref: cell };
        sum = addRational(sum, cellValues[cell]);
      }
      return { ok: true, value: sum };
    }
    if (token.type === "cell") {
      consume();
      const ref = parseCellRef(token.value);
      if (!ref || !Object.hasOwn(cellValues, ref)) return { ok: false, error: "referencia_desconocida", ref: ref || token.value };
      return { ok: true, value: cellValues[ref] };
    }
    if (token.type === "number") {
      consume();
      const literal = parseLiteral(token.value);
      if (!literal) return { ok: false, error: "formula_no_valida" };
      return { ok: true, value: literal };
    }
    return { ok: false, error: "formula_no_valida" };
  }

  const result = parseExpression();
  if (!result.ok) return result;
  if (position !== tokens.length) return { ok: false, error: "formula_no_valida" };
  return { ok: true, valueCents: rationalToCents(result.value) };
}

/**
 * Evalúa una fórmula contra un mapa de celdas.
 * `cells` es un objeto `{ "Hoja!A1": <centavos como string|number|BigInt> }`.
 * Devuelve `{ ok: true, valueCents }` o `{ ok: false, error, ref? }`.
 */
export function evaluateFormula(formula, cells = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(cells || {})) {
    const ref = parseCellRef(key);
    if (!ref) continue;
    try {
      normalized[ref] = rational(BigInt(String(value?.minor ?? value ?? "0")));
    } catch {
      return { ok: false, error: "valor_no_numerico", ref: key };
    }
  }
  return evaluateWithCells(formula, normalized);
}

/**
 * Verifica que el valor mostrado de una celda coincida con su fórmula evaluada.
 * Devuelve `{ matches, evaluatedCents, error }`.
 */
export function verifyCellFormula({ formula, valueCents, cells }) {
  if (!formula) return { matches: true, evaluatedCents: valueCents ?? null, error: null };
  const evaluated = evaluateFormula(formula, cells);
  if (!evaluated.ok) return { matches: false, evaluatedCents: null, error: evaluated.error };
  const shown = String(valueCents ?? "");
  return { matches: shown === evaluated.valueCents, evaluatedCents: evaluated.valueCents, error: null };
}

export const __test = { normalizeCellRef, parseRangeRef, rationalToCents };
