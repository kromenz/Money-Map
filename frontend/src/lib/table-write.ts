/**
 * Acrescentar linhas a tabela `Transactions` por cirurgia no XML.
 *
 * Mesmo espirito do sheet-write.ts: regex e cortes sobre strings, sem parser de
 * XML e sem ExcelJS (que deita fora os graficos ao regravar). Mexe-se so nas
 * celulas das linhas novas, no `ref` da tabela e do `autoFilter`, e na
 * `<dimension>` do separador; o resto do documento sai como entrou.
 *
 * O Excel recusa o ficheiro ("We found a problem with some content") se as
 * `<c>` de uma `<row>` nao estiverem por ordem de coluna, ou as `<row>` por
 * ordem de numero. Por isso cada linha e reconstruida com as celulas ordenadas,
 * e uma linha nova entra no sitio certo entre as outras.
 */

import { excelSerial } from "./excel-date";
import { SheetWriteError } from "./sheet-write";

export type TableRowInput = {
  /** YYYY-MM-DD. Vai como numero de serie do Excel. */
  date: string;
  /** O rotulo do mes como na linha de cabecalho da grelha ("SEPT", nao "SEP"). */
  monthLabel: string;
  category: string;
  description?: string;
  amount: number;
};

export type TableInfo = {
  /** O `ref` da tabela, com o cabecalho. Ex.: "B2:F120". */
  ref: string;
  /** Primeira linha do `ref` (a do cabecalho, se a tabela o tem). */
  firstRow: number;
  /** Ultima linha do `ref`. */
  lastRow: number;
  firstCol: string;
  lastCol: string;
  /**
   * As colunas pela ordem da tabela, a primeira em `firstCol`. A formula
   * calculada vem sem o "=" e ja sem as escapagens do XML, como o Excel a
   * mostra, mas com as referencias estruturadas na forma do ficheiro
   * (`Transactions[[#This Row],[Date]]`, nao `[@Date]`).
   */
  columns: { name: string; calculatedFormula: string | null }[];
};

const REQUIRED_COLUMNS = ["Date", "Month", "Category", "Description", "Amount"] as const;
type ColumnName = (typeof REQUIRED_COLUMNS)[number];

// --- Utilitarios ------------------------------------------------------------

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

/**
 * Texto seguro para um no de texto XML. Os caracteres de controlo que o XML 1.0
 * nao admite saem: um so que fosse deixava o ficheiro ilegivel para o Excel.
 */
function escapeXmlText(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function attributesOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) out[m[1]] = decodeXmlText(m[2] ?? m[3] ?? "");
  return out;
}

/** "A" -> 1, "Z" -> 26, "AA" -> 27. */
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

function splitRef(ref: string): { col: string; row: number } {
  const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref);
  if (!m) throw new SheetWriteError(`Referencia invalida: ${ref}`);
  return { col: m[1], row: Number(m[2]) };
}

/** "B2:F10" -> os dois cantos. Uma so celula ("A1") vale como "A1:A1". */
function splitRange(range: string): { start: { col: string; row: number }; end: { col: string; row: number } } {
  const [a, b] = range.split(":");
  const start = splitRef(a);
  return { start, end: b === undefined ? start : splitRef(b) };
}

/** Ver sheet-write.ts: quantificadores preguicosos para nao engolir `<x/>` ate ao fecho seguinte. */
function rowPattern(row: number): RegExp {
  return new RegExp(`<row\\b[^>]*?\\br="${row}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`);
}

const CELL_RE = /<c\b[^>]*?\br="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;

type Cell = { col: string; xml: string };

function cellsOf(rowXml: string): Cell[] {
  return [...rowXml.matchAll(CELL_RE)].map((m) => ({ col: m[1], xml: m[0] }));
}

function findRow(sheetXml: string, row: number): string | null {
  const m = rowPattern(row).exec(sheetXml);
  return m ? m[0] : null;
}

function findCell(rowXml: string | null, col: string): string | null {
  if (rowXml === null) return null;
  const hit = cellsOf(rowXml).find((c) => c.col === col);
  return hit ? hit.xml : null;
}

function styleOf(cellXml: string | null): string | null {
  if (cellXml === null) return null;
  const open = /^<c\b[^>]*?\/?>/.exec(cellXml);
  const m = open ? /\ss="(\d+)"/.exec(open[0]) : null;
  return m ? m[1] : null;
}

/**
 * A celula tem conteudo? Uma formula, um `<v>` com texto ou um `<is>` com
 * texto. Uma `<c r s/>` so com estilo, ou um `<v></v>`, e vazia.
 */
function hasContent(cellXml: string | null): boolean {
  if (cellXml === null) return false;
  if (/<f\b/.test(cellXml)) return true;
  if (/<v>[^<]+<\/v>/.test(cellXml)) return true;
  const inline = /<is>([\s\S]*?)<\/is>/.exec(cellXml);
  if (inline && /<t\b[^>]*>[^<]+<\/t>/.test(inline[1])) return true;
  return false;
}

/** Mata o ruido da virgula flutuante (0.1+0.2), como o clean() do sheet-write. */
function cleanNumber(value: number): string {
  if (!Number.isFinite(value)) throw new SheetWriteError(`Valor invalido: ${value}`);
  return String(Number(value.toFixed(10)));
}

// --- Tabela -----------------------------------------------------------------

/** O `ref`, os limites e as colunas da tabela, lidos do XML dela. */
export function readTableInfo(tableXml: string): TableInfo {
  const tag = /<table\b[^>]*>/.exec(tableXml);
  if (!tag) throw new SheetWriteError("O XML da tabela nao tem <table>");
  const ref = attributesOf(tag[0]).ref;
  if (!ref) throw new SheetWriteError("A tabela nao tem ref");
  const { start, end } = splitRange(ref);

  const columns: TableInfo["columns"] = [];
  const colRe = /<tableColumn\b([^>]*?)(?:\/>|>([\s\S]*?)<\/tableColumn>)/g;
  let m: RegExpExecArray | null;
  while ((m = colRe.exec(tableXml)) !== null) {
    const name = attributesOf(m[1]).name ?? "";
    const calc = m[2] ? /<calculatedColumnFormula\b[^>]*>([\s\S]*?)<\/calculatedColumnFormula>/.exec(m[2]) : null;
    const formula = calc ? decodeXmlText(calc[1]).trim().replace(/^=/, "") : null;
    columns.push({ name, calculatedFormula: formula === "" ? null : formula });
  }

  return {
    ref,
    firstRow: start.row,
    lastRow: end.row,
    firstCol: start.col,
    lastCol: end.col,
    columns,
  };
}

/** Troca o fim do `ref` da tabela e do `autoFilter` para `lastRow`. */
function stretchTable(tableXml: string, info: TableInfo, lastRow: number): string {
  const newRef = `${info.firstCol}${info.firstRow}:${info.lastCol}${lastRow}`;
  const withTable = tableXml.replace(/<table\b[^>]*>/, (open) =>
    open.replace(/(\sref=")[^"]*(")/, (_, a: string, b: string) => `${a}${newRef}${b}`)
  );
  return withTable.replace(/<autoFilter\b[^>]*?\/?>/, (open) =>
    open.replace(/(\sref=")[^"]*(")/, (_, a: string, b: string) => `${a}${newRef}${b}`)
  );
}

// --- Separador --------------------------------------------------------------

/** Celulas novas de uma linha, por coluna. `null` tira a celula que la estiver. */
type RowCells = Map<string, string | null>;

/**
 * Reconstroi a linha com as celulas novas no lugar das que tinham o mesmo `r`,
 * todas por ordem de coluna. A etiqueta de abertura (com o `spans`) fica como
 * estava; uma `<row .../>` passa a forma aberta.
 */
/**
 * Uma celula que e a mestra de uma formula partilhada (`<f t="shared" ref=..
 * si=..>`) nao pode perder o `<f>`: as filhas (`<f t="shared" si=../>`) ficavam
 * sem formula e o Excel pedia para reparar o ficheiro. Se a celula nova tambem
 * e formula (o Month calculado), guarda-se o `<f>` da mestra e so muda a cache;
 * se nao for, recusa-se em vez de estragar o livro.
 */
function keepSharedMaster(existing: string | undefined, next: string): string {
  if (existing === undefined) return next;
  const master = /<f\b(?=[^>]*\bt="shared")(?=[^>]*\bref=")[^>]*>[\s\S]*?<\/f>/.exec(existing);
  if (!master) return next;
  if (!/<f\b[^>]*>[\s\S]*?<\/f>/.test(next)) {
    throw new SheetWriteError(
      "A linha vazia da tabela tem uma formula partilhada noutra coluna: nao a sei preencher"
    );
  }
  return next.replace(/<f\b[^>]*>[\s\S]*?<\/f>/, () => master[0]);
}

function mergeRow(rowXml: string, cells: RowCells): string {
  const open = /^<row\b[^>]*?\/?>/.exec(rowXml);
  if (!open) throw new SheetWriteError(`Linha com forma inesperada: ${rowXml.slice(0, 40)}`);
  const selfClosing = open[0].endsWith("/>");
  const openTag = selfClosing ? `${open[0].slice(0, -2).replace(/\s+$/, "")}>` : open[0];
  const inner = selfClosing ? "" : rowXml.slice(open[0].length, -"</row>".length);

  const existing = cellsOf(inner);
  // O que nao e <c> (um <extLst>, por exemplo) fica depois das celulas.
  let rest = inner;
  for (const c of existing) rest = rest.replace(c.xml, () => "");

  const byCol = new Map<string, string>();
  for (const c of existing) byCol.set(c.col, c.xml);
  for (const [col, xml] of cells) {
    if (xml === null) byCol.delete(col);
    else byCol.set(col, keepSharedMaster(byCol.get(col), xml));
  }

  const ordered = [...byCol.entries()]
    .sort((a, b) => colIndex(a[0]) - colIndex(b[0]))
    .map(([, xml]) => xml);
  return `${openTag}${ordered.join("")}${rest}</row>`;
}

/** Poe a linha `row` no XML: funde-a se ja existe, senao cria-a no sitio certo. */
function putRow(sheetXml: string, row: number, cells: RowCells): string {
  const current = findRow(sheetXml, row);
  if (current !== null) {
    const merged = mergeRow(current, cells);
    return sheetXml.replace(current, () => merged);
  }

  const fresh = mergeRow(`<row r="${row}"></row>`, cells);
  for (const m of sheetXml.matchAll(/<row\b[^>]*?\br="(\d+)"/g)) {
    if (Number(m[1]) > row) {
      const at = m.index ?? 0;
      return `${sheetXml.slice(0, at)}${fresh}${sheetXml.slice(at)}`;
    }
  }
  if (/<sheetData\s*\/>/.test(sheetXml)) {
    return sheetXml.replace(/<sheetData\s*\/>/, () => `<sheetData>${fresh}</sheetData>`);
  }
  if (!sheetXml.includes("</sheetData>")) throw new SheetWriteError("O separador nao tem <sheetData>");
  return sheetXml.replace("</sheetData>", () => `${fresh}</sheetData>`);
}

/** A `<dimension>` passa a cobrir tambem o retangulo dado. */
function coverDimension(
  sheetXml: string,
  firstCol: string,
  firstRow: number,
  lastCol: string,
  lastRow: number
): string {
  return sheetXml.replace(/<dimension\b[^>]*?\/?>/, (tag) =>
    tag.replace(/(\sref=")([^"]*)(")/, (all, a: string, range: string, b: string) => {
      let r: ReturnType<typeof splitRange>;
      try {
        r = splitRange(range);
      } catch {
        return all;
      }
      const c1 = Math.min(colIndex(r.start.col), colIndex(firstCol));
      const c2 = Math.max(colIndex(r.end.col), colIndex(lastCol));
      const r1 = Math.min(r.start.row, firstRow);
      const r2 = Math.max(r.end.row, lastRow);
      const next = c1 === c2 && r1 === r2 ? `${colName(c1)}${r1}` : `${colName(c1)}${r1}:${colName(c2)}${r2}`;
      return `${a}${next}${b}`;
    })
  );
}

// --- Escrita ----------------------------------------------------------------

function styleAttr(s: string | null): string {
  return s === null ? "" : ` s="${s}"`;
}

function numberCell(ref: string, s: string | null, value: string): string {
  return `<c r="${ref}"${styleAttr(s)}><v>${value}</v></c>`;
}

function textCell(ref: string, s: string | null, text: string): string {
  return (
    `<c r="${ref}"${styleAttr(s)} t="inlineStr">` +
    `<is><t xml:space="preserve">${escapeXmlText(text)}</t></is></c>`
  );
}

function formulaTextCell(ref: string, s: string | null, formula: string, cached: string): string {
  return (
    `<c r="${ref}"${styleAttr(s)} t="str">` +
    `<f>${escapeXmlText(formula)}</f><v>${escapeXmlText(cached)}</v></c>`
  );
}

/**
 * Acrescenta as entradas a tabela, uma por linha, por ordem.
 *
 * A linha de destino e a primeira do bloco de linhas vazias no fim da tabela
 * (sem Category e sem Amount; a coluna Month calculada nao conta). Sem linhas
 * vazias no fim, a tabela estica para baixo. Linhas vazias no meio nunca se
 * usam: podem ser espaco que o utilizador deixou de proposito.
 *
 * Cada celula leva o estilo da mesma coluna na linha de cima; na primeira
 * linha de dados, o que a propria celula ja tiver.
 */
export function appendTableRows(
  sheetXml: string,
  tableXml: string,
  rows: TableRowInput[]
): { sheetXml: string; tableXml: string; rowNumbers: number[] } {
  if (rows.length === 0) return { sheetXml, tableXml, rowNumbers: [] };

  const info = readTableInfo(tableXml);
  const tag = /<table\b[^>]*>/.exec(tableXml);
  const attrs = attributesOf(tag ? tag[0] : "");
  if (Number(attrs.totalsRowCount ?? "0") > 0) {
    throw new SheetWriteError("A tabela Transactions tem linha de totais: nao sei acrescentar linhas");
  }
  const headerRows = attrs.headerRowCount === undefined ? 1 : Number(attrs.headerRowCount);
  const dataFirst = info.firstRow + headerRows;

  // A coluna de cada nome, a partir de firstCol pela ordem das tableColumns.
  const firstColIndex = colIndex(info.firstCol);
  const colOf = {} as Record<ColumnName, string>;
  let monthFormula: string | null = null;
  for (const name of REQUIRED_COLUMNS) {
    const i = info.columns.findIndex((c) => c.name === name);
    if (i === -1) throw new SheetWriteError(`A tabela Transactions nao tem a coluna ${name}`);
    colOf[name] = colName(firstColIndex + i);
    if (name === "Month") monthFormula = info.columns[i].calculatedFormula;
  }

  // O bloco de linhas vazias no fim, contado de baixo para cima.
  let firstFree = info.lastRow + 1;
  for (let r = info.lastRow; r >= dataFirst; r -= 1) {
    const row = findRow(sheetXml, r);
    if (hasContent(findCell(row, colOf.Category)) || hasContent(findCell(row, colOf.Amount))) break;
    firstFree = r;
  }

  let xml = sheetXml;
  const rowNumbers: number[] = [];
  rows.forEach((entry, i) => {
    const r = firstFree + i;
    rowNumbers.push(r);

    const own = findRow(xml, r);
    // A linha de cima ja com as escritas anteriores deste lote: linhas seguidas
    // herdam umas das outras.
    const above = r > dataFirst ? findRow(xml, r - 1) : null;
    const style = (col: string) => {
      const fromAbove = r > dataFirst ? styleOf(findCell(above, col)) : null;
      return fromAbove ?? styleOf(findCell(own, col));
    };

    const ref = (name: ColumnName) => `${colOf[name]}${r}`;
    const cells: RowCells = new Map();
    cells.set(colOf.Date, numberCell(ref("Date"), style(colOf.Date), String(excelSerial(entry.date))));
    cells.set(
      colOf.Month,
      monthFormula !== null
        ? formulaTextCell(ref("Month"), style(colOf.Month), monthFormula, entry.monthLabel)
        : textCell(ref("Month"), style(colOf.Month), entry.monthLabel)
    );
    cells.set(colOf.Category, textCell(ref("Category"), style(colOf.Category), entry.category));
    const description = entry.description ?? "";
    const descStyle = style(colOf.Description);
    cells.set(
      colOf.Description,
      description !== ""
        ? textCell(ref("Description"), descStyle, description)
        : descStyle !== null
          ? `<c r="${ref("Description")}"${styleAttr(descStyle)}/>`
          : null
    );
    cells.set(colOf.Amount, numberCell(ref("Amount"), style(colOf.Amount), cleanNumber(entry.amount)));

    xml = putRow(xml, r, cells);
  });

  const lastWritten = rowNumbers[rowNumbers.length - 1];
  let outTable = tableXml;
  if (lastWritten > info.lastRow) outTable = stretchTable(tableXml, info, lastWritten);
  xml = coverDimension(xml, info.firstCol, info.firstRow, info.lastCol, Math.max(lastWritten, info.lastRow));

  return { sheetXml: xml, tableXml: outTable, rowNumbers };
}
