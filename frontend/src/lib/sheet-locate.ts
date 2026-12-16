import ExcelJS from "exceljs";
import type { Section, SheetTarget } from "@/types/expense";

/**
 * O alvo nao existe na folha. Distinto de um erro interno: a culpa e do pedido,
 * e a resposta ao browser e 400 e nao 500.
 *
 * O `missing` diz QUAL a categoria em falta, quando ha uma. Sem ele, quem
 * apanha o erro so sabe que "alguma" falhou -- e a escrita da ponte manda
 * categorias que o utilizador nunca pos na folha (Trading 212, Dividends,
 * Interest), portanto essa e a falha mais provavel e a que mais precisa de
 * ser dita pelo nome.
 */
export class SheetTargetError extends Error {
  readonly missing?: { section: Section; group: string; name: string };

  constructor(message: string, missing?: { section: Section; group: string; name: string }) {
    super(message);
    this.missing = missing;
  }
}

export type CellTargets = {
  /** Ex.: "H26". */
  cell: string;
  /**
   * Subtotal do grupo, ou null quando a categoria nao esta dentro de nenhum
   * grupo, ou quando a folha nao tem essa linha. O parser so recolhe checksums
   * de grupo quando o grupo tem nome, por isso null aqui significa "nao ha nada
   * a verificar", nao "nao encontrei".
   */
  groupSubtotal: string | null;
  /** Linha `Monthly Totals` da seccao, ou null se a folha nao a tiver. */
  sectionTotal: string | null;
  /**
   * A formula da celula, sem o "=", ou null se a celula e um valor a seco.
   * Numa formula partilhada (`<f t="shared" si=..>` sem texto) vem a da
   * celula-mestre, ja deslocada para esta celula -- como o parser a le.
   */
  formula: string | null;
  /**
   * A celula soma a tabela Transactions: a formula comeca por
   * `SUMIFS(Transactions[`, sem olhar a maiusculas. So conta num livro com a
   * tabela: num livro antigo e sempre false, e nao se usa.
   */
  sumsTable: boolean;
  /**
   * O texto do cabecalho da coluna do mes, tal como esta na grelha ("SEPT",
   * nao "SEP"). E o que o SUMIFS compara com a coluna Month da tabela.
   */
  monthLabel: string;
};

const SUMS_TABLE = /^SUMIFS\(Transactions\[/i;

/** A formula da celula, sem "=", resolvendo a partilhada pela celula-mestre. */
function formulaOf(cell: ExcelJS.Cell): string | null {
  // O getter `formula` do ExcelJS ja segue o `sharedFormula` ate a celula-mestre
  // e desloca as referencias. Num valor que nao e formula devolve undefined.
  const f = (cell as unknown as { formula?: unknown }).formula;
  if (typeof f !== "string") return null;
  const trimmed = f.trim().replace(/^=/, "");
  return trimmed === "" ? null : trimmed;
}

// As mesmas colunas de budget.parser.ts. B = rotulo, C..N = meses.
const LABEL_COL = 2;
const FIRST_MONTH_COL = 3;
const LAST_MONTH_COL = 14;

const SECTION_LABELS: Record<string, Section> = {
  Income: "income",
  Savings: "savings",
  Expenses: "expenses",
};

const SECTION_END_LABEL = "Monthly Totals";

/** A coluna do mes. Janeiro = C. */
export function columnLetter(month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new SheetTargetError(`Mes fora da gama: ${month}`);
  }
  return String.fromCharCode("A".charCodeAt(0) + FIRST_MONTH_COL - 1 + month - 1);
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
 * As celulas com dados sao quase todas formulas (=42.88+11.39). O exceljs
 * devolve {formula, result} nesses casos, e o numero cru nos outros.
 *
 * Uma formula com cache a zero (<f>..</f><v>0</v>) tem de dar 0, nao null:
 * o cell.value do exceljs 4.4 copia o result so quando e truthy (ver
 * FormulaValue._copyModel), por isso {formula} chega sem result e a linha
 * passava por cabecalho de grupo. O cell.result le o modelo directo e guarda
 * o zero. Sem <v> nenhum continua a dar null -- "sem cache = cabecalho".
 *
 * Identico a numericValue de budget.parser.ts: a verificacao do import so
 * bate se os dois lados classificarem a linha da mesma maneira.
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

function hasMonths(ws: ExcelJS.Worksheet, row: number): boolean {
  for (let c = FIRST_MONTH_COL; c <= LAST_MONTH_COL; c += 1) {
    if (numericValue(ws.getCell(row, c)) !== null) return true;
  }
  return false;
}

/**
 * Onde escrever, e que subtotais e que passam a estar errados por causa disso.
 *
 * A sequencia de decisoes por linha e a mesma de parseBudgetWorkbook. Nao e
 * codigo partilhado -- os dois pacotes nao partilham nada -- mas e a mesma
 * ordem, deliberadamente, para se comparar a olho. A divergencia entre os dois
 * e apanhada pela verificacao do import, que reverte se os totais nao baterem.
 */
export async function locateCells(
  file: Uint8Array,
  target: SheetTarget
): Promise<CellTargets> {
  const column = columnLetter(target.month);

  const wb = new ExcelJS.Workbook();
  // Buffer.from copia. Passar `file.buffer` directamente lia o ArrayBuffer
  // inteiro por baixo do Uint8Array, que pode ser maior do que a vista quando
  // vem de um readFile.
  await wb.xlsx.load(Buffer.from(file) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new SheetTargetError("O ficheiro nao tem nenhuma folha");

  let headerRow = 0;
  for (let r = 1; r <= ws.rowCount; r += 1) {
    if (textValue(ws.getCell(r, FIRST_MONTH_COL)).toUpperCase() === "JAN") {
      headerRow = r;
      break;
    }
  }
  if (headerRow === 0) {
    throw new SheetTargetError("Nao encontrei a linha de cabecalho");
  }

  let section: Section | null = null;
  let group = "";

  let cellRow: number | null = null;
  let groupRow: number | null = null;
  let sectionRow: number | null = null;

  for (let r = headerRow + 1; r <= ws.rowCount; r += 1) {
    const label = textValue(ws.getCell(r, LABEL_COL));

    const maybeSection = SECTION_LABELS[label];
    if (maybeSection) {
      section = maybeSection;
      group = "";
      continue;
    }

    if (!section) continue;

    if (label === SECTION_END_LABEL) {
      if (section === target.section) sectionRow = r;
      section = null;
      group = "";
      continue;
    }

    const months = hasMonths(ws, r);

    // A segunda condicao e a mesma do isNamedSubtotal de budget.parser.ts: a
    // folha de 2026 escreve "Total <grupo>" na linha de subtotal, que antes
    // nao tinha rotulo. So o rotulo exacto do grupo em que se esta.
    if (label === "" || (group !== "" && label === `Total ${group}`)) {
      // Subtotal de grupo. Exige meses numericos para que uma linha em branco
      // dentro de um grupo nao seja lida como o subtotal desse grupo.
      if (group !== "" && months) {
        if (section === target.section && group === target.group) groupRow = r;
      }
      continue;
    }

    // Cabecalho de grupo: tem rotulo mas nenhuma celula de mes.
    if (!months) {
      group = label;
      continue;
    }

    if (
      section === target.section &&
      group === target.group &&
      label === target.name
    ) {
      cellRow = r;
    }
  }

  if (cellRow === null) {
    throw new SheetTargetError(
      `A folha nao tem ${target.section}/${target.group}/${target.name}`,
      { section: target.section, group: target.group, name: target.name }
    );
  }

  const cell = `${column}${cellRow}`;
  const formula = formulaOf(ws.getCell(cell));

  return {
    cell,
    groupSubtotal: groupRow === null ? null : `${column}${groupRow}`,
    sectionTotal: sectionRow === null ? null : `${column}${sectionRow}`,
    formula,
    sumsTable: formula !== null && SUMS_TABLE.test(formula),
    monthLabel: textValue(ws.getCell(headerRow, FIRST_MONTH_COL + target.month - 1)),
  };
}
