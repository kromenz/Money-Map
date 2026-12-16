import ExcelJS from "exceljs";
import { toStored } from "./budget.grid";
import { parcelsMatch, type Parcel } from "./budget.parcels";

export type Section = "income" | "savings" | "expenses";

export type ParsedCategory = {
  section: Section;
  group: string;
  name: string;
  sortOrder: number;
};

export type ParsedCell = {
  section: Section;
  group: string;
  name: string;
  month: number;
  sheetValue: number;
  /**
   * A formula crua da celula, quando ela e uma formula. E aqui que vivem as
   * parcelas -- `=42.88+11.39` sao duas compras, e o valor em cache sozinho
   * ja as perdeu. null quando a celula tem um numero escrito a mao.
   */
  formula: string | null;
  /**
   * As compras da celula tiradas da tabela Transactions, uma por linha e pela
   * ordem da tabela. So existe quando a celula e um `SUMIFS(Transactions[`
   * e as linhas somam ao valor em cache; null em tudo o resto, e entao as
   * parcelas saem da formula, como antes.
   */
  tableParcels: Parcel[] | null;
};

/** Uma linha da tabela que nenhuma celula da grelha conta. */
export type NotCountedRow = {
  /** A linha no separador, como o Excel a numera. */
  row: number;
  /** O texto do Month tal como esta (ou "" se vazio). */
  month: string;
  category: string;
  amount: number;
};

/** Uma celula SUMIFS cujas linhas da tabela nao somam ao valor em cache. */
export type ParcelMismatch = {
  /** Endereco na grelha, ex.: "C61". */
  cell: string;
  name: string;
  month: number;
};

export type MonthlyTotals = {
  /** 12 posicoes, indice 0 = Janeiro. null = formula sem valor em cache. */
  months: (number | null)[];
};

export type SheetChecksums = {
  sections: Record<Section, MonthlyTotals>;
  groups: Record<string, MonthlyTotals>;
};

export type ParsedWorkbook = {
  year: number;
  categories: ParsedCategory[];
  cells: ParsedCell[];
  checksums: SheetChecksums;
  /** Vazio num livro sem tabela Transactions. */
  notCounted: NotCountedRow[];
  parcelMismatches: ParcelMismatch[];
};

const LABEL_COL = 2;
const FIRST_MONTH_COL = 3;
const LAST_MONTH_COL = 14;

const SECTION_LABELS: Record<string, Section> = {
  Income: "income",
  Savings: "savings",
  Expenses: "expenses",
};

const SECTION_END_LABEL = "Monthly Totals";

/**
 * A linha de subtotal de um grupo quando a folha lhe da nome: "Total
 * Transportation" dentro do grupo Transportation.
 *
 * A folha de 2025 deixava essa linha sem rotulo; a de 2026 passou a
 * escreve-lo. Sem esta regra a linha era lida como mais uma categoria, a
 * despesa de cada mes saia a dobrar, e a verificacao recusava o import.
 *
 * So o rotulo exacto do grupo em que se esta. Um "Total ..." qualquer continua
 * a ser uma categoria a que o utilizador deu esse nome -- adivinhar mais do
 * que isto fazia desaparecer categorias verdadeiras.
 *
 * O locateCells do frontend (sheet-locate.ts) tem a mesma regra, de
 * proposito: os dois tem de classificar cada linha da mesma maneira.
 */
export function isNamedSubtotal(label: string, group: string): boolean {
  return group !== "" && label === `Total ${group}`;
}

/**
 * As celulas com dados sao quase todas formulas (=42.88+11.39). O exceljs
 * devolve {formula, result} nesses casos, e o numero cru nos outros.
 *
 * Uma celula que partilha a formula de outra traz so `sharedFormula` (o
 * endereco da celula-mestre). O `cell.formula` do exceljs resolve-a: pega na
 * formula da mestre e desloca as referencias relativas ate esta celula. Um
 * livro preenchido "para o lado" no Excel tem os SUMIFS assim, e sem isto a
 * celula nao era reconhecida como soma da tabela. O escritor do frontend
 * segue a mesma regra.
 */
function formulaOf(cell: ExcelJS.Cell): string | null {
  const v = cell.value;
  if (v && typeof v === "object") {
    const own = (v as { formula?: unknown }).formula;
    if (typeof own === "string") return own;
    if (typeof (v as { sharedFormula?: unknown }).sharedFormula === "string") {
      const resolved = cell.formula;
      if (typeof resolved === "string" && resolved !== "") return resolved;
    }
  }
  return null;
}

/** A celula soma a tabela: `SUMIFS(Transactions[...` logo a cabeca. */
function sumsTable(formula: string | null): boolean {
  return formula !== null && /^\s*=?\s*SUMIFS\(\s*Transactions\[/i.test(formula);
}

/** A letra da coluna, para as colunas da grelha (A..Z chegam). */
function columnLetter(col: number): string {
  return String.fromCharCode(64 + col);
}

/**
 * Uma formula com cache a zero (<f>..</f><v>0</v>) da 0, nao null. O
 * cell.value do exceljs 4.4 so copia o result quando e truthy
 * (FormulaValue._copyModel); o cell.result le o modelo e guarda o zero. Sem
 * <v> continua a dar null. Identico ao numericValue de sheet-locate.ts no
 * frontend -- os dois lados tem de classificar as linhas da mesma maneira.
 */
function numericValue(cell: ExcelJS.Cell): number | null {
  const v = cell.value;
  if (typeof v === "number") return v;
  if (v && typeof v === "object") {
    const result = (v as { result?: unknown }).result;
    if (typeof result === "number") return result;
    if (typeof cell.result === "number") return cell.result;
  }
  return null;
}

function textValue(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") {
    const rich = (v as { richText?: { text: string }[] }).richText;
    if (Array.isArray(rich)) return rich.map((r) => r.text).join("").trim();
    const result = (v as { result?: unknown }).result;
    if (typeof result === "string") return result.trim();
  }
  return "";
}

/**
 * O ficheiro nao tem o formato esperado. Distinto de um erro interno: a culpa e
 * do ficheiro, portanto a resposta e 400 e nao 500.
 */
export class WorkbookFormatError extends Error {}

function findHeaderRow(ws: ExcelJS.Worksheet): number {
  for (let r = 1; r <= ws.rowCount; r += 1) {
    if (textValue(ws.getCell(r, FIRST_MONTH_COL)).toUpperCase() === "JAN") {
      return r;
    }
  }
  throw new WorkbookFormatError(
    "Nao encontrei a linha de cabecalho: nenhuma celula da coluna C diz JAN"
  );
}

/**
 * A regra de sinal nao vive aqui -- vive no toStored do budget.grid.ts, que e a
 * fonte unica da convencao de armazenamento. Esta funcao continua exportada
 * porque o import usa-a com o `Section` do parser, mas nao decide nada.
 */
export function signedAmount(section: Section, sheetValue: number): number {
  return toStored(section, sheetValue);
}

function monthValues(ws: ExcelJS.Worksheet, row: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let c = FIRST_MONTH_COL; c <= LAST_MONTH_COL; c += 1) {
    out.push(numericValue(ws.getCell(row, c)));
  }
  return out;
}

/** As formulas dos doze meses da linha, alinhadas com o monthValues. */
function monthFormulas(ws: ExcelJS.Worksheet, row: number): (string | null)[] {
  const out: (string | null)[] = [];
  for (let c = FIRST_MONTH_COL; c <= LAST_MONTH_COL; c += 1) {
    out.push(formulaOf(ws.getCell(row, c)));
  }
  return out;
}

/** Os rotulos dos doze meses, como a linha de cabecalho os escreve (SEPT). */
function monthLabels(ws: ExcelJS.Worksheet, headerRow: number): string[] {
  const out: string[] = [];
  for (let c = FIRST_MONTH_COL; c <= LAST_MONTH_COL; c += 1) {
    out.push(textValue(ws.getCell(headerRow, c)).toUpperCase());
  }
  return out;
}

/** Uma linha da tabela Transactions, ja lida. */
type TableRow = {
  row: number;
  month: string;
  category: string;
  description: string;
  /** null quando a celula esta vazia ou nao e numero. */
  amount: number | null;
};

type TableShape = {
  sheet: ExcelJS.Worksheet;
  headerRow: number;
  /** null quando o exceljs nao deu o ref: le-se ate a primeira linha vazia. */
  lastRow: number | null;
  cols: { month: number; category: number; description: number; amount: number };
};

const TABLE_NAME = "Transactions";

function columnNumber(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/** "B2:F410" -> cantos. null se nao for um intervalo. */
function decodeRef(
  ref: string
): { startCol: number; startRow: number; endCol: number; endRow: number } | null {
  const m = /^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  return {
    startCol: columnNumber(m[1]),
    startRow: Number(m[2]),
    endCol: columnNumber(m[3]),
    endRow: Number(m[4]),
  };
}

/**
 * As colunas pela ordem do livro (Date | Month | Category | Description |
 * Amount), corrigidas pelos cabecalhos quando eles dizem outra coisa.
 */
function tableColumns(
  sheet: ExcelJS.Worksheet,
  headerRow: number,
  startCol: number,
  endCol: number
): TableShape["cols"] {
  const cols = {
    month: startCol + 1,
    category: startCol + 2,
    description: startCol + 3,
    amount: startCol + 4,
  };
  for (let c = startCol; c <= endCol; c += 1) {
    const header = textValue(sheet.getCell(headerRow, c)).toLowerCase();
    if (header === "month") cols.month = c;
    else if (header === "category") cols.category = c;
    else if (header === "description") cols.description = c;
    else if (header === "amount") cols.amount = c;
  }
  return cols;
}

type LoadedTable = {
  name?: string;
  displayName?: string;
  tableRef?: string;
};

/**
 * A tabela pelo nome, em qualquer separador. Sem ref (o exceljs nem sempre o
 * da), cai para o separador "Transactions" com o cabecalho na linha 2 e as
 * colunas a partir da B, que e o desenho do livro de 2026.
 */
function findTransactionsTable(wb: ExcelJS.Workbook): TableShape | null {
  for (const sheet of wb.worksheets) {
    const tables =
      (sheet as unknown as { tables?: Record<string, { model?: LoadedTable }> })
        .tables ?? {};
    for (const table of Object.values(tables)) {
      const model = table?.model;
      if (!model) continue;
      const named = [model.name, model.displayName].some(
        (n) => typeof n === "string" && n.toLowerCase() === TABLE_NAME.toLowerCase()
      );
      if (!named) continue;
      const ref = typeof model.tableRef === "string" ? decodeRef(model.tableRef) : null;
      if (ref) {
        return {
          sheet,
          headerRow: ref.startRow,
          lastRow: ref.endRow,
          cols: tableColumns(sheet, ref.startRow, ref.startCol, ref.endCol),
        };
      }
      return {
        sheet,
        headerRow: 2,
        lastRow: null,
        cols: tableColumns(sheet, 2, 2, 6),
      };
    }
  }

  const sheet = wb.getWorksheet(TABLE_NAME);
  if (!sheet) return null;
  return { sheet, headerRow: 2, lastRow: null, cols: tableColumns(sheet, 2, 2, 6) };
}

function readTableRows(shape: TableShape): TableRow[] {
  const { sheet, cols } = shape;
  const out: TableRow[] = [];
  const last = shape.lastRow ?? sheet.rowCount;
  for (let r = shape.headerRow + 1; r <= last; r += 1) {
    const month = textValue(sheet.getCell(r, cols.month));
    const category = textValue(sheet.getCell(r, cols.category));
    const amount = numericValue(sheet.getCell(r, cols.amount));
    // Sem ref, a tabela acaba na primeira linha sem nada nas tres colunas que
    // o SUMIFS olha. Com ref, uma linha vazia no meio e so espaco.
    if (shape.lastRow === null && month === "" && category === "" && amount === null) {
      break;
    }
    const descCell = sheet.getCell(r, cols.description);
    const description =
      typeof descCell.value === "number" ? String(descCell.value) : textValue(descCell);
    out.push({ row: r, month, category, description, amount });
  }
  return out;
}

/** Uma celula SUMIFS da grelha, com ou sem valor. */
type TableCell = {
  address: string;
  name: string;
  month: number;
  /** null quando a celula vale 0 ou nao tem cache: nao virou ParsedCell. */
  parsed: ParsedCell | null;
};

function cellKey(name: string, month: number): string {
  return `${name.toLowerCase()}|${month}`;
}

/**
 * Junta as linhas da tabela as celulas da grelha que as somam.
 *
 * O SUMIFS de cada celula olha para o nome da categoria (a coluna B da linha)
 * e para o rotulo do mes (o cabecalho da coluna). A comparacao do Excel nao
 * distingue maiusculas, e esta tambem nao.
 *
 * As caches continuam a ser a unica fonte dos montantes: as linhas so viram
 * parcelas quando somam ao valor da celula. Quando nao somam, a celula fica
 * sem parcelas da tabela e o relatorio diz qual e.
 */
function attachTable(
  rows: TableRow[],
  labels: string[],
  categories: ParsedCategory[],
  tableCells: TableCell[]
): { notCounted: NotCountedRow[]; parcelMismatches: ParcelMismatch[] } {
  const known = new Set(categories.map((c) => c.name.toLowerCase()));
  const byCell = new Map<string, Parcel[]>();
  const notCounted: NotCountedRow[] = [];

  for (const row of rows) {
    // Sem categoria e sem valor, a linha nao diz nada: e espaco em branco.
    if (row.category === "" && row.amount === null) continue;
    // Sem valor nao ha nada a contar.
    if (row.amount === null) continue;

    const month = row.month === "" ? 0 : labels.indexOf(row.month.toUpperCase()) + 1;
    if (month === 0 || !known.has(row.category.toLowerCase())) {
      notCounted.push({
        row: row.row,
        month: row.month,
        category: row.category,
        amount: row.amount,
      });
      continue;
    }

    const key = cellKey(row.category, month);
    const list = byCell.get(key) ?? [];
    list.push({ value: row.amount, note: row.description === "" ? null : row.description });
    byCell.set(key, list);
  }

  const parcelMismatches: ParcelMismatch[] = [];
  for (const cell of tableCells) {
    const parcels = byCell.get(cellKey(cell.name, cell.month)) ?? [];
    if (cell.parsed) {
      if (parcelsMatch(parcels, cell.parsed.sheetValue)) {
        cell.parsed.tableParcels = parcels.map((p) => ({ ...p }));
      } else {
        parcelMismatches.push({ cell: cell.address, name: cell.name, month: cell.month });
      }
      continue;
    }
    // Celula a zero (ou sem cache) com linhas que nao somam zero: a cache esta
    // velha, e a grelha mostra menos do que a tabela tem.
    const total = parcels.reduce((acc, p) => acc + p.value, 0);
    if (Math.abs(total) >= 0.005) {
      parcelMismatches.push({ cell: cell.address, name: cell.name, month: cell.month });
    }
  }

  return { notCounted, parcelMismatches };
}

export async function parseBudgetWorkbook(
  buffer: Buffer,
  year: number
): Promise<ParsedWorkbook> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch (err) {
    // Um .xlsx e um zip. Se nem isso for, o exceljs lanca um erro seu ("Can't
    // find end of central directory") que sairia como 500. A culpa continua a
    // ser do ficheiro.
    throw new WorkbookFormatError(
      `Nao consegui ler o ficheiro como .xlsx: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new WorkbookFormatError("O ficheiro nao tem nenhuma folha");

  const headerRow = findHeaderRow(ws);

  const categories: ParsedCategory[] = [];
  const cells: ParsedCell[] = [];
  const tableCells: TableCell[] = [];
  const emptyMonths = (): MonthlyTotals => ({ months: Array(12).fill(null) });
  const checksums: SheetChecksums = {
    sections: {
      income: emptyMonths(),
      savings: emptyMonths(),
      expenses: emptyMonths(),
    },
    groups: {},
  };

  let section: Section | null = null;
  let group = "";
  let sortOrder = 0;

  for (let r = headerRow + 1; r <= ws.rowCount; r += 1) {
    const label = textValue(ws.getCell(r, LABEL_COL));
    const months = monthValues(ws, r);
    const formulas = monthFormulas(ws, r);
    const hasMonths = months.some((v) => v !== null);

    const maybeSection = SECTION_LABELS[label];
    if (maybeSection) {
      section = maybeSection;
      group = "";
      continue;
    }

    if (!section) continue;

    if (label === SECTION_END_LABEL) {
      checksums.sections[section] = { months };
      section = null;
      group = "";
      continue;
    }

    if (label === "" || isNamedSubtotal(label, group)) {
      // Subtotal de grupo. Exige meses numericos para que uma linha em branco
      // dentro de um grupo nao seja lida como o subtotal desse grupo.
      if (group !== "" && hasMonths) {
        checksums.groups[`${section}/${group}`] = { months };
      }
      continue;
    }

    // Cabecalho de grupo: tem rotulo mas nenhuma celula de mes.
    //
    // A regra anterior era "o total anual nao e numerico", e estava errada: o
    // Excel omite o valor em cache quando o resultado e zero, portanto toda a
    // categoria a zeros era lida como grupo, desaparecia, e passava a ser o
    // grupo das categorias seguintes. E a presenca das celulas que distingue --
    // um 0 e um valor, ausencia nao e.
    if (!hasMonths) {
      group = label;
      continue;
    }

    sortOrder += 1;
    categories.push({ section, group, name: label, sortOrder });

    // section e group sao `let` do ciclo; fixa-los aqui mantem o tipo estreitado
    // dentro do callback, que de outra forma volta a ver `Section | null`.
    const rowSection = section;
    const rowGroup = group;
    const gridRow = r;

    months.forEach((value, i) => {
      let parsed: ParsedCell | null = null;
      if (value !== null && value !== 0) {
        parsed = {
          section: rowSection,
          group: rowGroup,
          name: label,
          month: i + 1,
          sheetValue: value,
          formula: formulas[i],
          tableParcels: null,
        };
        cells.push(parsed);
      }
      if (sumsTable(formulas[i])) {
        tableCells.push({
          address: `${columnLetter(FIRST_MONTH_COL + i)}${gridRow}`,
          name: label,
          month: i + 1,
          parsed,
        });
      }
    });
  }

  // Modo tabela: as compras de cada celula SUMIFS sao as linhas da tabela.
  // Num livro sem tabela, nada disto corre e tudo fica como antes.
  const table = findTransactionsTable(wb);
  const { notCounted, parcelMismatches } = table
    ? attachTable(
        readTableRows(table),
        monthLabels(ws, headerRow),
        categories,
        tableCells
      )
    : { notCounted: [], parcelMismatches: [] };

  return { year, categories, cells, checksums, notCounted, parcelMismatches };
}
