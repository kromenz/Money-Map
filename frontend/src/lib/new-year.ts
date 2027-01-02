/**
 * Criar o livro do ano seguinte a partir de um livro no formato Transactions.
 *
 * Cirurgia no XML, como o applyExpenses: o ExcelJS deitava fora os graficos, a
 * validacao x14 da lista das categorias e o SORT da Chart Data. Na copia mexe-se
 * so na grelha, no separador e na parte da tabela, e no workbook.xml; o resto
 * do zip sai como entrou.
 *
 * Os passos sao os da spec (seccao 5): tabela vazia com o Month calculado,
 * grelha toda em SUMIFS com a cache a zero, link da proxima linha pela tabela,
 * a verificacao "Not counted", a linha "Monthly remaining" a partir do saldo de
 * dezembro da origem, e o Excel a recalcular tudo ao abrir.
 */

import { unzipSync, zipSync } from "fflate";
import { formatEur } from "./format";
import { readTableInfo } from "./table-write";
import { resolveWorkbookParts } from "./xlsx-parts";

/** A origem nao tem a tabela Transactions: nao ha de onde fazer o ano novo. */
export class NotTransactionsFormatError extends Error {
  constructor() {
    super("No workbook in the Transactions format to start from");
  }
}

const TABLE = "Transactions";
const LABEL_COL = "B";
const MONTH_COLS = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];
const ANNUAL_COL = "O";

const SECTION_LABELS = { Income: "income", Savings: "savings", Expenses: "expenses" } as const;
type Section = (typeof SECTION_LABELS)[keyof typeof SECTION_LABELS];
const SECTION_END_LABEL = "Monthly Totals";
const REMAINING_LABEL = "Monthly remaining";
const POTENTIAL_LABEL = "Potential to Save";
const NOT_COUNTED_LABEL = "Not counted";

const WORKBOOK = "xl/workbook.xml";
const WORKBOOK_RELS = "xl/_rels/workbook.xml.rels";
const CONTENT_TYPES = "[Content_Types].xml";
const CALC_CHAIN = "xl/calcChain.xml";

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const encode = (s: string) => new TextEncoder().encode(s);

// --- Utilitarios de XML -------------------------------------------------------

function decodeXmlText(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

function escapeXmlText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function attributesOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) out[m[1]] = decodeXmlText(m[2] ?? m[3] ?? "");
  return out;
}

/** "A" -> 1, "AA" -> 27. */
function colIndex(col: string): number {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/** 1 -> "A", 27 -> "AA". */
function colName(index: number): string {
  let n = index;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function splitRef(ref: string): { col: string; row: number } | null {
  const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref);
  return m ? { col: m[1], row: Number(m[2]) } : null;
}

type Rect = { c1: number; r1: number; c2: number; r2: number };

function rectOf(range: string): Rect | null {
  const [a, b] = range.split(":");
  const s = splitRef(a);
  const e = b === undefined ? s : splitRef(b);
  if (!s || !e) return null;
  return { c1: colIndex(s.col), r1: s.row, c2: colIndex(e.col), r2: e.row };
}

const intersects = (a: Rect, b: Rect) =>
  a.c1 <= b.c2 && b.c1 <= a.c2 && a.r1 <= b.r2 && b.r1 <= a.r2;

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i + 1);
}

/** xl/worksheets/sheet1.xml -> xl/worksheets/_rels/sheet1.xml.rels */
function relsPathOf(path: string): string {
  const i = path.lastIndexOf("/");
  return `${path.slice(0, i + 1)}_rels/${path.slice(i + 1)}.rels`;
}

function resolveTarget(baseDir: string, target: string): string {
  const joined = target.startsWith("/") ? target.slice(1) : `${baseDir}${target}`;
  const parts: string[] = [];
  for (const segment of joined.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") parts.pop();
    else parts.push(segment);
  }
  return parts.join("/");
}

/** As partes ligadas a `partPath` por uma relacao cujo Type acaba em `/<kind>`. */
function relatedParts(files: Record<string, Uint8Array>, partPath: string, kind: string): string[] {
  const rels = files[relsPathOf(partPath)];
  if (!rels) return [];
  const out: string[] = [];
  for (const tag of decode(rels).match(/<Relationship\b[^>]*>/g) ?? []) {
    const a = attributesOf(tag);
    if (a.TargetMode === "External") continue;
    if (!(a.Type ?? "").endsWith(`/${kind}`)) continue;
    out.push(resolveTarget(dirOf(partPath), a.Target ?? ""));
  }
  return out;
}

// --- Leitura do separador -----------------------------------------------------

/** Os textos do sharedStrings.xml, pela ordem. A fonetica (<rPh>) nao conta. */
function readSharedStrings(files: Record<string, Uint8Array>): string[] {
  const path = relatedParts(files, "xl/workbook.xml", "sharedStrings")[0] ?? "xl/sharedStrings.xml";
  const bytes = files[path];
  if (!bytes) return [];
  return [...decode(bytes).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
      .map((t) => decodeXmlText(t[1]))
      .join("")
  );
}

const ROW_RE = /<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g;
const CELL_RE = /<c\b[^>]*?\br="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;

function rowPattern(row: number): RegExp {
  return new RegExp(`<row\\b[^>]*?\\br="${row}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`);
}

/** As celulas de um separador, linha a linha e por coluna. */
type Grid = Map<number, Map<string, string>>;

function readGrid(sheetXml: string): Grid {
  const grid: Grid = new Map();
  for (const rowMatch of sheetXml.match(ROW_RE) ?? []) {
    for (const c of rowMatch.matchAll(CELL_RE)) {
      const r = Number(c[2]);
      if (!grid.has(r)) grid.set(r, new Map());
      grid.get(r).set(c[1], c[0]);
    }
  }
  return grid;
}

function openTagOf(cell: string): string {
  const m = /^<c\b[^>]*?\/?>/.exec(cell);
  return m ? m[0] : "<c>";
}

function typeOf(cell: string): string | null {
  const t = attributesOf(openTagOf(cell)).t;
  return t === undefined ? null : t;
}

function styleOf(cell: string | null | undefined): string | null {
  if (!cell) return null;
  const s = attributesOf(openTagOf(cell)).s;
  return s === undefined ? null : s;
}

function cellText(cell: string | undefined, sst: string[]): string {
  if (!cell) return "";
  const t = typeOf(cell);
  if (t === "s") {
    const v = /<v>([^<]*)<\/v>/.exec(cell);
    return v ? (sst[Number(v[1])] ?? "").trim() : "";
  }
  if (t === "inlineStr") {
    const is = /<is>([\s\S]*?)<\/is>/.exec(cell);
    if (!is) return "";
    return [...is[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((x) => decodeXmlText(x[1])).join("").trim();
  }
  if (t === "str") {
    const v = /<v>([^<]*)<\/v>/.exec(cell);
    return v ? decodeXmlText(v[1]).trim() : "";
  }
  return "";
}

/** O numero em cache (escrito ou de formula), ou null. Como o numericValue do locateCells. */
function cellNumber(cell: string | undefined): number | null {
  if (!cell) return null;
  const t = typeOf(cell);
  if (t !== null && t !== "n") return null;
  const v = /<v>([^<]*)<\/v>/.exec(cell);
  if (!v || v[1].trim() === "") return null;
  const n = Number(v[1]);
  return Number.isFinite(n) ? n : null;
}

/** O texto do <f> (descodificado), ou null. Uma partilhada dependente nao tem texto. */
function ownFormula(cell: string | undefined): string | null {
  if (!cell) return null;
  const m = /<f\b[^>]*>([^<]*)<\/f>/.exec(cell);
  return m ? decodeXmlText(m[1]) : null;
}

function hasContent(cell: string | undefined): boolean {
  if (!cell) return false;
  if (/<f\b/.test(cell)) return true;
  if (/<v>[^<]+<\/v>/.test(cell)) return true;
  const inline = /<is>([\s\S]*?)<\/is>/.exec(cell);
  return inline !== null && /<t\b[^>]*>[^<]+<\/t>/.test(inline[1]);
}

// --- Escrita no separador -----------------------------------------------------

/**
 * Reconstroi a linha `row` com as celulas mudadas por `edit`, todas por ordem
 * de coluna (o Excel recusa o ficheiro se nao estiverem). A etiqueta de
 * abertura fica como estava. Se a linha nao existe, cria-se no sitio certo.
 */
function editRow(
  sheetXml: string,
  row: number,
  edit: (cells: Map<string, string>) => void
): string {
  const current = rowPattern(row).exec(sheetXml);
  const rowXml = current ? current[0] : `<row r="${row}"/>`;

  const open = /^<row\b[^>]*?\/?>/.exec(rowXml)[0];
  const selfClosing = open.endsWith("/>");
  const openTag = selfClosing ? `${open.slice(0, -2).replace(/\s+$/, "")}>` : open;
  const inner = selfClosing ? "" : rowXml.slice(open.length, -"</row>".length);

  const cells = new Map<string, string>();
  let rest = inner;
  for (const c of inner.matchAll(CELL_RE)) {
    cells.set(c[1], c[0]);
    rest = rest.replace(c[0], () => "");
  }
  edit(cells);
  if (!current && cells.size === 0) return sheetXml;

  const ordered = [...cells.entries()]
    .sort((a, b) => colIndex(a[0]) - colIndex(b[0]))
    .map(([, xml]) => xml);
  const rebuilt = `${openTag}${ordered.join("")}${rest}</row>`;

  if (current) return sheetXml.replace(current[0], () => rebuilt);

  for (const m of sheetXml.matchAll(/<row\b[^>]*?\br="(\d+)"/g)) {
    if (Number(m[1]) > row) {
      const at = m.index ?? 0;
      return `${sheetXml.slice(0, at)}${rebuilt}${sheetXml.slice(at)}`;
    }
  }
  if (/<sheetData\s*\/>/.test(sheetXml)) {
    return sheetXml.replace(/<sheetData\s*\/>/, () => `<sheetData>${rebuilt}</sheetData>`);
  }
  return sheetXml.replace("</sheetData>", () => `${rebuilt}</sheetData>`);
}

const styleAttr = (s: string | null) => (s === null ? "" : ` s="${s}"`);

function formulaCell(ref: string, s: string | null, formula: string): string {
  return `<c r="${ref}"${styleAttr(s)}><f>${escapeXmlText(formula)}</f><v>0</v></c>`;
}

/**
 * A formula fica e a cache passa a 0. Cache a zero e nao vazia: uma cache
 * vazia fazia o parser ler a linha como cabecalho de grupo, e o primeiro
 * import do ano novo era recusado.
 */
function zeroCache(cell: string): string {
  const f = /<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(cell);
  if (!f) return cell;
  const open = openTagOf(cell);
  const openForm = (open.endsWith("/>") ? `${open.slice(0, -2).replace(/\s+$/, "")}>` : open).replace(
    /\s+t="[^"]*"/,
    ""
  );
  return `${openForm}${f[0]}<v>0</v></c>`;
}

/** A `<dimension>` passa a cobrir tambem a celula dada. */
function coverDimension(sheetXml: string, col: string, row: number): string {
  return sheetXml.replace(/<dimension\b[^>]*?\/?>/, (tag) =>
    tag.replace(/(\sref=")([^"]*)(")/, (all, a: string, range: string, b: string) => {
      const r = rectOf(range);
      if (!r) return all;
      const c1 = Math.min(r.c1, colIndex(col));
      const c2 = Math.max(r.c2, colIndex(col));
      const r1 = Math.min(r.r1, row);
      const r2 = Math.max(r.r2, row);
      return `${a}${colName(c1)}${r1}:${colName(c2)}${r2}${b}`;
    })
  );
}

// --- A grelha -----------------------------------------------------------------

type Layout = {
  header: number;
  monthLabels: string[];
  categoryRows: { row: number; label: string; section: Section }[];
  subtotalRows: number[];
  totals: Partial<Record<Section, number>>;
};

/**
 * A estrutura da grelha, com a mesma sequencia de decisoes do locateCells e do
 * parser: seccoes, cabecalhos de grupo, subtotais e categorias.
 */
function readLayout(grid: Grid, sst: string[]): Layout {
  const rows = [...grid.keys()].sort((a, b) => a - b);
  const header = rows.find((r) => cellText(grid.get(r).get(MONTH_COLS[0]), sst).toUpperCase() === "JAN");
  if (header === undefined) throw new Error("Nao encontrei a linha de cabecalho da grelha");
  const monthLabels = MONTH_COLS.map((c) => cellText(grid.get(header).get(c), sst));

  const layout: Layout = { header, monthLabels, categoryRows: [], subtotalRows: [], totals: {} };
  let section: Section | null = null;
  let group = "";
  for (const r of rows) {
    if (r <= header) continue;
    const cells = grid.get(r);
    const label = cellText(cells.get(LABEL_COL), sst);

    const maybe = (SECTION_LABELS as Record<string, Section>)[label];
    if (maybe) {
      section = maybe;
      group = "";
      continue;
    }
    if (section === null) continue;

    if (label === SECTION_END_LABEL) {
      layout.totals[section] = r;
      section = null;
      group = "";
      continue;
    }

    const months = MONTH_COLS.some((c) => cellNumber(cells.get(c)) !== null);
    if (label === "" || (group !== "" && label === `Total ${group}`)) {
      if (group !== "" && months) layout.subtotalRows.push(r);
      continue;
    }
    if (!months) {
      group = label;
      continue;
    }
    layout.categoryRows.push({ row: r, label, section });
  }
  return layout;
}

function sumifsFormula(col: string, row: number, header: number): string {
  return (
    `SUMIFS(${TABLE}[Amount],${TABLE}[Category],$${LABEL_COL}${row},` +
    `${TABLE}[Month],${col}$${header})`
  );
}

/** A formula da coluna Month: o mes da Date, com os rotulos do cabecalho da grelha. */
function monthColumnFormula(labels: string[]): string {
  const date = `${TABLE}[[#This Row],[Date]]`;
  const choices = labels.map((l) => `"${l.replace(/"/g, '""')}"`).join(",");
  return `IF(${date}="","",CHOOSE(MONTH(${date}),${choices}))`;
}

/** A celula referida na formula, numa linha dada (com ou sem $). */
function refersToRow(formula: string, row: number): boolean {
  return new RegExp(`(^|[^A-Za-z0-9_$])\\$?[A-Z]{1,3}\\$?${row}(?![0-9])`).test(formula);
}

/** O numero com no maximo 2 casas, sem ruido de virgula flutuante. */
const round2 = (n: number) => Math.round(n * 100) / 100;

/** "+540" ou "-12.5": o saldo como parcela de uma formula. */
function signed(n: number): string {
  return n < 0 ? `-${Math.abs(n)}` : `+${n}`;
}

/**
 * Passo 3: todas as celulas de categoria C..N passam ao SUMIFS da linha, com
 * cache 0 -- tambem as que tinham valor a mao ou formula partilhada. O total
 * anual (O) e os subtotais e totais de seccao ficam com a formula e cache 0.
 */
function cleanGrid(xml: string, layout: Layout): string {
  let out = xml;
  const replacedMasters = new Set<string>();

  for (const { row } of layout.categoryRows) {
    out = editRow(out, row, (cells) => {
      for (const col of MONTH_COLS) {
        const old = cells.get(col);
        const f = old ? /<f\b[^>]*>/.exec(old) : null;
        if (f) {
          const a = attributesOf(f[0]);
          if (a.t === "shared" && a.ref !== undefined && a.si !== undefined) replacedMasters.add(a.si);
        }
        cells.set(col, formulaCell(`${col}${row}`, styleOf(old), sumifsFormula(col, row, layout.header)));
      }
      const annual = cells.get(ANNUAL_COL);
      if (annual) cells.set(ANNUAL_COL, zeroCache(annual));
    });
  }

  for (const row of [...layout.subtotalRows, ...Object.values(layout.totals)]) {
    out = editRow(out, row, (cells) => {
      for (const col of [...MONTH_COLS, ANNUAL_COL]) {
        const c = cells.get(col);
        if (c) cells.set(col, zeroCache(c));
      }
    });
  }

  // Uma formula partilhada cuja celula-mestre foi substituida ficava sem
  // formula. Na folha de 2026 so os subtotais sao partilhados, e nunca com
  // uma categoria; se um livro o fizer, falha-se em vez de o estragar.
  for (const tag of out.match(/<f\b[^>]*>/g) ?? []) {
    const a = attributesOf(tag);
    if (a.t === "shared" && a.ref === undefined && a.si !== undefined && replacedMasters.has(a.si)) {
      throw new Error(`Formula partilhada ${a.si} ficou sem celula-mestre`);
    }
  }
  return out;
}

/**
 * Passo 6: a linha "Monthly remaining". Janeiro parte do saldo de dezembro da
 * origem, escrito como numero; os outros meses repetem o padrao do ultimo mes
 * da origem. Os valores a mao da origem nao passam. Devolve o saldo usado.
 */
function rewriteRemaining(
  xml: string,
  grid: Grid,
  sst: string[],
  layout: Layout
): { xml: string; carry: number } {
  const rows = [...grid.keys()].sort((a, b) => a - b);
  const rem = rows.find((r) => cellText(grid.get(r).get(LABEL_COL), sst) === REMAINING_LABEL);
  if (rem === undefined) return { xml, carry: 0 };

  const { income, savings, expenses } = layout.totals;
  if (income === undefined || savings === undefined || expenses === undefined) {
    return { xml, carry: 0 };
  }

  const last = MONTH_COLS[MONTH_COLS.length - 1];
  const lastCell = grid.get(rem).get(last);
  const cached = cellNumber(lastCell);
  const carry = cached === null ? 0 : round2(cached);

  // O -(Dividends+Interest) so entra se a origem o tiver no ultimo mes.
  const rowOf = (name: string) => layout.categoryRows.find((c) => c.label === name)?.row;
  const div = rowOf("Dividends");
  const int = rowOf("Interest");
  let lastFormula = ownFormula(lastCell);
  if (lastFormula === null && lastCell) {
    // Partilhada dependente: o texto esta na celula-mestre. As linhas sao as
    // mesmas, so as colunas mudam, e e isso que se procura.
    const f = /<f\b[^>]*>/.exec(lastCell);
    const si = f ? attributesOf(f[0]).si : undefined;
    for (const c of grid.get(rem).values()) {
      const mf = /<f\b([^>]*)>([^<]*)<\/f>/.exec(c);
      if (mf && si !== undefined && attributesOf(mf[1]).si === si) lastFormula = decodeXmlText(mf[2]);
    }
  }
  const withDivInt =
    div !== undefined &&
    int !== undefined &&
    lastFormula !== null &&
    refersToRow(lastFormula, div) &&
    refersToRow(lastFormula, int);

  const formulaFor = (i: number): string => {
    const c = MONTH_COLS[i];
    const base = `${c}${income}-${c}${savings}-${c}${expenses}`;
    const prev = i === 0 ? signed(carry) : `+${MONTH_COLS[i - 1]}${rem}`;
    const tail = withDivInt ? `-(${c}${div}+${c}${int})` : "";
    return `${base}${prev}${tail}`;
  };

  let out = editRow(xml, rem, (cells) => {
    MONTH_COLS.forEach((col, i) => {
      cells.set(col, formulaCell(`${col}${rem}`, styleOf(cells.get(col)), formulaFor(i)));
    });
  });
  if (withDivInt) out = alignIncomeTotals(out, income);
  return { xml: out, carry };
}

/** A formula com as referencias relativas a coluna `from` passadas para `to`. */
function shiftColumn(formula: string, from: string, to: string): string {
  if (from === to) return formula;
  return formula.replace(
    new RegExp(`(^|[^A-Za-z0-9_$.])${from}(\\$?\\d+)(?![A-Za-z0-9_(])`, "g"),
    (_, before: string, row: string) => `${before}${to}${row}`
  );
}

/** A formula de uma celula da linha; a de uma partilhada dependente vem da mestre, deslocada. */
function formulaInRow(cells: Map<string, string>, col: string): string | null {
  const cell = cells.get(col);
  if (!cell) return null;
  const own = ownFormula(cell);
  if (own !== null && own !== "") return own;
  const f = /<f\b[^>]*>/.exec(cell);
  const si = f ? attributesOf(f[0]).si : undefined;
  if (si === undefined) return null;
  for (const [masterCol, c] of cells) {
    const mf = /<f\b([^>]*)>([^<]+)<\/f>/.exec(c);
    if (mf && attributesOf(mf[1]).si === si) return shiftColumn(decodeXmlText(mf[2]), masterCol, col);
  }
  return null;
}

/**
 * O total mensal das receitas repete, em todos os meses, o padrao do ultimo
 * mes da origem -- como a linha "Monthly remaining", e pelo mesmo motivo.
 *
 * Na folha de 2026 so outubro a dezembro somavam Dividends e Interest no
 * total; o remaining desses meses tira-os outra vez, e fica certo. Repetir o
 * remaining de dezembro nos doze meses sem alinhar os totais tirava, de
 * janeiro a setembro, dividendos e juros que nunca tinham entrado.
 */
function alignIncomeTotals(xml: string, income: number): string {
  const last = MONTH_COLS[MONTH_COLS.length - 1];
  return editRow(xml, income, (cells) => {
    const pattern = formulaInRow(cells, last);
    if (pattern === null) return;

    // Fora dos meses (o total anual), uma partilhada dependente ficava sem
    // mestre: passa a ter a sua propria formula antes de os meses mudarem.
    const others = new Map<string, string>();
    for (const [col, cell] of cells) {
      if (MONTH_COLS.includes(col) || !/<f\b/.test(cell)) continue;
      const own = ownFormula(cell);
      if (own !== null && own !== "") continue;
      const resolved = formulaInRow(cells, col);
      if (resolved !== null) others.set(col, resolved);
    }
    for (const [col, formula] of others) {
      cells.set(col, formulaCell(`${col}${income}`, styleOf(cells.get(col)), formula));
    }

    for (const col of MONTH_COLS) {
      cells.set(col, formulaCell(`${col}${income}`, styleOf(cells.get(col)), shiftColumn(pattern, last, col)));
    }
  });
}

/** As ancoras dos desenhos (graficos, imagens) do separador, em celulas (base 1). */
function drawingAnchors(files: Record<string, Uint8Array>, sheetPath: string): Rect[] {
  const out: Rect[] = [];
  const num = (xml: string, tag: string) => {
    const m = new RegExp(`<(?:\\w+:)?${tag}>(\\d+)</(?:\\w+:)?${tag}>`).exec(xml);
    return m ? Number(m[1]) : 0;
  };
  const block = (xml: string, tag: string) => {
    const m = new RegExp(`<(?:\\w+:)?${tag}>([\\s\\S]*?)</(?:\\w+:)?${tag}>`).exec(xml);
    return m ? m[1] : null;
  };
  for (const path of relatedParts(files, sheetPath, "drawing")) {
    const bytes = files[path];
    if (!bytes) continue;
    const xml = decode(bytes);
    for (const m of xml.matchAll(/<(?:\w+:)?twoCellAnchor\b[\s\S]*?<\/(?:\w+:)?twoCellAnchor>/g)) {
      const from = block(m[0], "from");
      const to = block(m[0], "to");
      if (from === null || to === null) continue;
      out.push({
        c1: num(from, "col") + 1,
        r1: num(from, "row") + 1,
        c2: num(to, "col") + 1,
        r2: num(to, "row") + 1,
      });
    }
    // Ancora de uma celula: o tamanho vem em EMU. Estima-se com a linha e a
    // coluna por omissao do Excel (15pt e 64px); por excesso e melhor.
    for (const m of xml.matchAll(/<(?:\w+:)?oneCellAnchor\b[\s\S]*?<\/(?:\w+:)?oneCellAnchor>/g)) {
      const from = block(m[0], "from");
      const ext = /<(?:\w+:)?ext\b[^>]*>/.exec(m[0]);
      if (from === null || !ext) continue;
      const a = attributesOf(ext[0]);
      const c1 = num(from, "col") + 1;
      const r1 = num(from, "row") + 1;
      out.push({
        c1,
        r1,
        c2: c1 + Math.ceil(Number(a.cx ?? 0) / 609600),
        r2: r1 + Math.ceil(Number(a.cy ?? 0) / 190500),
      });
    }
  }
  return out;
}

/**
 * A linha "Not counted" que a origem ja traz, ou null. O valor e a primeira
 * celula a direita do rotulo com formula ou numero; sem ela, a coluna logo a
 * seguir a fusao do rotulo (ou a seguir ao rotulo).
 */
function findNotCounted(
  grid: Grid,
  sst: string[],
  merges: Rect[]
): { row: number; valueCol: number } | null {
  const rows = [...grid.keys()].sort((a, b) => a - b);
  for (const r of rows) {
    for (const [col, cell] of grid.get(r)) {
      if (cellText(cell, sst) !== NOT_COUNTED_LABEL) continue;
      const labelCol = colIndex(col);
      const value = [...grid.get(r).entries()]
        .filter(([c, x]) => colIndex(c) > labelCol && (/<f\b/.test(x) || cellNumber(x) !== null))
        .sort((a, b) => colIndex(a[0]) - colIndex(b[0]))[0];
      if (value) return { row: r, valueCol: colIndex(value[0]) };
      const merge = merges.find((m) => m.r1 === r && m.r2 === r && m.c1 === labelCol);
      return { row: r, valueCol: (merge ? merge.c2 : labelCol) + 1 };
    }
  }
  return null;
}

/**
 * Passo 5: a linha "Not counted", no bloco Yearly Summary, na primeira linha
 * livre abaixo de "Potential to Save", nas mesmas colunas do rotulo e do valor,
 * com os mesmos estilos e fusoes, e nunca debaixo de um grafico. Sem lugar ali
 * (ou sem o bloco), vai para baixo de tudo, nas colunas B e C.
 */
function addNotCounted(
  xml: string,
  files: Record<string, Uint8Array>,
  gridPath: string,
  grid: Grid,
  sst: string[],
  layout: Layout
): string {
  const { income, savings, expenses } = layout.totals;
  if (income === undefined || savings === undefined || expenses === undefined) {
    throw new Error("A grelha nao tem os tres totais de seccao");
  }
  const formula = `SUM(${TABLE}[Amount])-(${ANNUAL_COL}${income}+${ANNUAL_COL}${savings}+${ANNUAL_COL}${expenses})`;

  const merges = [...xml.matchAll(/<mergeCell\b[^>]*\bref="([^"]+)"[^>]*\/>/g)]
    .map((m) => rectOf(m[1]))
    .filter((r): r is Rect => r !== null);
  const anchors = drawingAnchors(files, gridPath);
  const rows = [...grid.keys()].sort((a, b) => a - b);
  const maxRow = rows.length === 0 ? 0 : rows[rows.length - 1];

  // A origem ja tem a linha (um livro que este mesmo codigo produziu): fica
  // onde esta e so se reescreve o valor. Procura-se em toda a grelha, porque
  // sem lugar no Yearly Summary ela foi para baixo de tudo.
  const existing = findNotCounted(grid, sst, merges);
  if (existing) {
    const { row, valueCol } = existing;
    const col = colName(valueCol);
    const ref = `${col}${row}`;
    const s = styleOf(grid.get(row).get(col));
    const out = editRow(xml, row, (cells) => {
      cells.set(col, formulaCell(ref, s, formula));
    });
    return coverDimension(out, col, row);
  }

  // O bloco do "Potential to Save": rotulo, valor, e as fusoes de cada um.
  let source: { row: number; labelCol: number; valueCol: number; endCol: number } | null = null;
  for (const r of rows) {
    if (r >= layout.header) break;
    for (const [col, cell] of grid.get(r)) {
      if (cellText(cell, sst) !== POTENTIAL_LABEL) continue;
      const labelCol = colIndex(col);
      const value = [...grid.get(r).entries()]
        .filter(([c, x]) => colIndex(c) > labelCol && (/<f\b/.test(x) || cellNumber(x) !== null))
        .sort((a, b) => colIndex(a[0]) - colIndex(b[0]))[0];
      if (!value) continue;
      const valueCol = colIndex(value[0]);
      const endCol = merges
        .filter((m) => m.r1 === r && m.r2 === r && (m.c1 === labelCol || m.c1 === valueCol))
        .reduce((acc, m) => Math.max(acc, m.c2), valueCol);
      source = { row: r, labelCol, valueCol, endCol };
      break;
    }
    if (source) break;
  }

  const labelCol = source ? source.labelCol : colIndex(LABEL_COL);
  const valueCol = source ? source.valueCol : colIndex(LABEL_COL) + 1;
  const endCol = source ? source.endCol : valueCol;

  const isFree = (r: number) => {
    const span: Rect = { c1: labelCol, r1: r, c2: endCol, r2: r };
    const cells = grid.get(r);
    if (cells) {
      for (const [c, x] of cells) {
        const i = colIndex(c);
        if (i >= labelCol && i <= endCol && hasContent(x)) return false;
      }
    }
    if (merges.some((m) => intersects(m, span))) return false;
    if (anchors.some((a) => intersects(a, span))) return false;
    return true;
  };

  let target: number | null = null;
  if (source) {
    for (let r = source.row + 1; r < layout.header; r += 1) {
      if (isFree(r)) {
        target = r;
        break;
      }
    }
  }
  if (target === null) {
    for (let r = maxRow + 2; target === null; r += 1) if (isFree(r)) target = r;
  }
  const row = target;

  let out = editRow(xml, row, (cells) => {
    for (let i = labelCol; i <= endCol; i += 1) {
      const col = colName(i);
      const s = source ? styleOf(grid.get(source.row).get(col)) : null;
      const ref = `${col}${row}`;
      if (i === labelCol) {
        cells.set(
          col,
          `<c r="${ref}"${styleAttr(s)} t="inlineStr"><is><t>${NOT_COUNTED_LABEL}</t></is></c>`
        );
      } else if (i === valueCol) {
        cells.set(col, formulaCell(ref, s, formula));
      } else if (s !== null) {
        cells.set(col, `<c r="${ref}"${styleAttr(s)}/>`);
      }
    }
  });

  // As fusoes do bloco, repetidas na linha nova.
  if (source) {
    const fresh = merges
      .filter((m) => m.r1 === source.row && m.r2 === source.row && m.c1 >= labelCol && m.c2 <= endCol)
      .map((m) => `<mergeCell ref="${colName(m.c1)}${row}:${colName(m.c2)}${row}"/>`);
    if (fresh.length > 0) {
      out = out.replace(/<mergeCells\b([^>]*)>([\s\S]*?)<\/mergeCells>/, (_, attrs: string, inner: string) => {
        const all = `${inner}${fresh.join("")}`;
        const count = (all.match(/<mergeCell\b/g) ?? []).length;
        const a = /\bcount="\d+"/.test(attrs)
          ? attrs.replace(/\bcount="\d+"/, `count="${count}"`)
          : `${attrs} count="${count}"`;
        return `<mergeCells${a}>${all}</mergeCells>`;
      });
    }
  }

  return coverDimension(out, colName(endCol), row);
}

// --- O separador e a tabela Transactions -------------------------------------

/**
 * Passos 1, 2 e 4: a tabela fica com uma linha de dados vazia (com o Month
 * calculado), as outras linhas perdem o conteudo e guardam o estilo, e o link
 * "Go to next empty row" passa a contar a coluna Category da tabela.
 */
function emptyTable(
  sheetXml: string,
  tableXml: string,
  monthLabels: string[]
): { sheetXml: string; tableXml: string } {
  const info = readTableInfo(tableXml);
  const tag = /<table\b[^>]*>/.exec(tableXml);
  const attrs = attributesOf(tag ? tag[0] : "");
  const headerRows = attrs.headerRowCount === undefined ? 1 : Number(attrs.headerRowCount);
  const dataFirst = info.firstRow + headerRows;
  const firstColIndex = colIndex(info.firstCol);
  const lastColIndex = colIndex(info.lastCol);

  const monthIndex = info.columns.findIndex((c) => c.name === "Month");
  if (monthIndex === -1) throw new Error("A tabela Transactions nao tem a coluna Month");
  const monthCol = colName(firstColIndex + monthIndex);
  const formula = monthColumnFormula(monthLabels);

  // A tabela: o ref e o do autoFilter acabam na primeira linha de dados.
  const newRef = `${info.firstCol}${info.firstRow}:${info.lastCol}${dataFirst}`;
  const setRef = (open: string) => open.replace(/(\sref=")[^"]*(")/, (_, a: string, b: string) => `${a}${newRef}${b}`);
  let table = tableXml.replace(/<table\b[^>]*>/, setRef).replace(/<autoFilter\b[^>]*?\/?>/, setRef);
  // Os filtros e a ordenacao do ano anterior ficam para tras: o sortState
  // apontava para linhas que ja nao existem (o Excel pedia para reparar) e um
  // filtro de NOV/DEC esconderia as linhas de janeiro.
  table = table
    .replace(/<sortState\b[^>]*?(?:\/>|>[\s\S]*?<\/sortState>)/g, "")
    .replace(/<filterColumn\b[^>]*?(?:\/>|>[\s\S]*?<\/filterColumn>)/g, "")
    .replace(/(<autoFilter\b[^>]*?)>\s*<\/autoFilter>/, "$1/>");

  const calc = `<calculatedColumnFormula>${escapeXmlText(formula)}</calculatedColumnFormula>`;
  const monthColumn = /<tableColumn\b[^>]*\bname="Month"[^>]*?(?:\/>|>[\s\S]*?<\/tableColumn>)/.exec(table);
  if (!monthColumn) throw new Error("A tabela Transactions nao tem a coluna Month");
  const col = monthColumn[0];
  let newCol: string;
  if (col.endsWith("/>")) {
    newCol = `${col.slice(0, -2).replace(/\s+$/, "")}>${calc}</tableColumn>`;
  } else if (/<calculatedColumnFormula\b/.test(col)) {
    newCol = col.replace(/<calculatedColumnFormula\b[\s\S]*?<\/calculatedColumnFormula>/, () => calc);
  } else {
    newCol = col.replace(/^(<tableColumn\b[^>]*>)/, (open: string) => `${open}${calc}`);
  }
  table = table.replace(col, () => newCol);

  // O separador: as celulas da tabela nas linhas de dados ficam so com o estilo.
  let sheet = sheetXml;
  for (let r = dataFirst; r <= info.lastRow; r += 1) {
    sheet = editRow(sheet, r, (cells) => {
      for (const [c, x] of [...cells.entries()]) {
        const i = colIndex(c);
        if (i < firstColIndex || i > lastColIndex) continue;
        const s = styleOf(x);
        if (s === null) cells.delete(c);
        else cells.set(c, `<c r="${c}${r}"${styleAttr(s)}/>`);
      }
      if (r === dataFirst) {
        const s = styleOf(cells.get(monthCol));
        cells.set(
          monthCol,
          `<c r="${monthCol}${r}"${styleAttr(s)} t="str"><f>${escapeXmlText(formula)}</f><v></v></c>`
        );
      }
    });
  }

  // O link conta a coluna Category da tabela, que cresce com ela, e nao um
  // intervalo fixo que deixa de apontar bem quando a tabela passa do fim.
  sheet = sheet.replace(/(<f\b[^>]*>)([^<]*HYPERLINK[^<]*)(<\/f>)/g, (_, a: string, body: string, b: string) =>
    `${a}${body.replace(/COUNTA\(\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+\)/g, `COUNTA(${TABLE}[Category])`)}${b}`
  );

  return { sheetXml: sheet, tableXml: table };
}

// --- Fecho --------------------------------------------------------------------

/** O Excel recalcula tudo ao abrir: as caches a zero passam a valores certos. */
function withFullCalc(workbookXml: string): string {
  if (/<calcPr[^>]*fullCalcOnLoad="1"/.test(workbookXml)) return workbookXml;
  if (/<calcPr\b/.test(workbookXml)) {
    return workbookXml.replace(/<calcPr\b([^>]*?)\s*\/>/, '<calcPr$1 fullCalcOnLoad="1"/>');
  }
  return workbookXml.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
}

/** O calcChain sai, com o override e a relacao: desactualizado, o Excel acusa o ficheiro. */
function dropCalcChain(files: Record<string, Uint8Array>): void {
  delete files[CALC_CHAIN];
  if (files[CONTENT_TYPES]) {
    files[CONTENT_TYPES] = encode(
      decode(files[CONTENT_TYPES]).replace(/<Override[^>]*calcChain[^>]*\/>/g, "")
    );
  }
  if (files[WORKBOOK_RELS]) {
    files[WORKBOOK_RELS] = encode(
      decode(files[WORKBOOK_RELS]).replace(/<Relationship[^>]*Type="[^"]*\/calcChain"[^>]*\/>/g, "")
    );
  }
}

/**
 * O livro do ano seguinte, feito a partir de `source` (um livro com a tabela
 * Transactions). Devolve os bytes do .xlsx novo e o saldo com que janeiro
 * comeca (a cache de dezembro da linha "Monthly remaining" da origem).
 *
 * Lanca NotTransactionsFormatError se a origem nao tem a tabela.
 */
export function buildNextYearWorkbook(source: Uint8Array): { bytes: Uint8Array; januaryCarry: number } {
  const files = unzipSync(source);
  const parts = resolveWorkbookParts(files);
  if (parts.transactions === null) throw new NotTransactionsFormatError();

  const gridPath = parts.grid.path;
  const txPath = parts.transactions.sheet.path;
  const tablePath = parts.transactions.tablePath;
  if (!files[gridPath] || !files[txPath] || !files[tablePath]) {
    throw new Error("O .xlsx nao tem as partes da grelha ou da tabela");
  }
  if (gridPath === txPath) throw new Error("A tabela Transactions esta no separador da grelha");

  const sst = readSharedStrings(files);
  const gridXml = decode(files[gridPath]);
  const grid = readGrid(gridXml);
  const layout = readLayout(grid, sst);

  let xml = cleanGrid(gridXml, layout);
  const remaining = rewriteRemaining(xml, grid, sst, layout);
  xml = addNotCounted(remaining.xml, files, gridPath, grid, sst, layout);
  files[gridPath] = encode(xml);

  const table = emptyTable(decode(files[txPath]), decode(files[tablePath]), layout.monthLabels);
  files[txPath] = encode(table.sheetXml);
  files[tablePath] = encode(table.tableXml);

  files[WORKBOOK] = encode(withFullCalc(decode(files[WORKBOOK])));
  dropCalcChain(files);

  return { bytes: zipSync(files), januaryCarry: remaining.carry };
}

// --- Para o ecra --------------------------------------------------------------

/**
 * O ano a oferecer no botao "New <year> workbook".
 *
 * Primeiro o proprio ano de `today`, se ainda nao tem livro e ha um anterior
 * de onde partir: quem nao o criou em dezembro ficava sem botao a 1 de
 * janeiro, precisamente quando mais precisa dele. Depois, a partir de 1 de
 * dezembro, o ano seguinte, se tambem ainda nao tiver livro.
 */
export function showCreateNextYear(today: string, years: number[]): number | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(today);
  if (!m) return null;
  const current = Number(m[1]);
  if (!years.includes(current)) {
    // Sem nenhum ano anterior nao ha origem: o botao so dava um erro.
    return years.some((y) => y < current) ? current : null;
  }
  if (Number(m[2]) !== 12) return null;
  const next = current + 1;
  return years.includes(next) ? null : next;
}

/** Hoje em YYYY-MM-DD, na hora local: e o dia que o utilizador ve no relogio. */
export function localIsoDate(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** O aviso de sucesso: de onde parte janeiro, e que o utilizador o corrige se dezembro mudar. */
export function nextYearCreatedMessage(januaryCarry: number, carryDate: string, hidden = false): string {
  return (
    `January starts from ${formatEur(januaryCarry, hidden)}, December's remaining on ${carryDate}; ` +
    "fix it in the sheet if December changes"
  );
}
