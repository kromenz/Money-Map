import ExcelJS from "exceljs";
import { evaluateFormula } from "./cell-formula";
import type { Edit } from "./sheet-write";

// As mesmas colunas de sheet-locate.ts e de budget.parser.ts.
const LABEL_COL = 2;
const FIRST_MONTH_COL = 3;
const LAST_MONTH_COL = 14;

const REMAINING_LABEL = "Monthly remaining";

function textValue(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") {
    const rich = (v as { richText?: { text: string }[] }).richText;
    if (Array.isArray(rich)) return rich.map((r) => r.text).join("").trim();
  }
  return "";
}

/**
 * Numero escrito a mao, ou o valor em cache de uma formula. Senao, null.
 * Um cache a zero da 0: o cell.value do exceljs larga o result quando e
 * falsy, o cell.result nao (ver numericValue de sheet-locate.ts).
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

/** A linha "Monthly remaining", ou null se a folha nao a tiver. */
function remainingRow(ws: ExcelJS.Worksheet): number | null {
  for (let r = 1; r <= ws.rowCount; r += 1) {
    if (textValue(ws.getCell(r, LABEL_COL)) === REMAINING_LABEL) return r;
  }
  return null;
}

/**
 * O saldo que a folha diz que ainda ha por gastar em cada mes: a linha
 * "Monthly remaining", por baixo das tres seccoes.
 *
 * Le-se da folha em vez de se recalcular. A conta nao e "receita menos despesa
 * menos poupanca" do mes -- arrasta o saldo do mes anterior, comeca num mes e
 * num valor que o utilizador escolheu, e leva acertos escritos a mao dentro da
 * formula. Refazer isso aqui era adivinhar regras que so existem na folha, e
 * foi exactamente essa adivinha que punha a app a mostrar 224 quando a folha
 * dizia 1065.
 *
 * Devolve null quando a folha nao tem a linha (a de 2025 nao tem). Dentro do
 * array, null e um mes sem saldo: um traco, uma celula vazia, ou uma formula
 * sem valor em cache. Nunca zero -- zero e um saldo, ausencia nao e.
 *
 * O valor e a cache da celula: a que o Excel guardou, ou a que a app la deixou
 * ao escrever um lancamento (ver remainingEdits).
 */
export async function readMonthlyRemaining(
  file: Uint8Array
): Promise<(number | null)[] | null> {
  const wb = new ExcelJS.Workbook();
  // Buffer.from copia -- ver a nota no locateCells sobre o ArrayBuffer por
  // baixo de um Uint8Array vindo de um readFile.
  await wb.xlsx.load(Buffer.from(file) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return null;

  const row = remainingRow(ws);
  if (row === null) return null;

  const months: (number | null)[] = [];
  for (let c = FIRST_MONTH_COL; c <= LAST_MONTH_COL; c += 1) {
    months.push(numericValue(ws.getCell(row, c)));
  }
  return months;
}

/**
 * As edicoes que poem a cache da linha "Monthly remaining" de acordo com o
 * resto da folha, depois de um lancamento ter mudado os totais.
 *
 * Sem isto o saldo ficava no valor de antes do lancamento ate alguem abrir e
 * gravar a folha no Excel. Continua a nao se adivinhar regra nenhuma: faz-se a
 * conta que esta escrita em cada celula. So muda a cache -- as formulas, os
 * valores a mao e os tracos ficam como estao, e uma formula que nao se saiba
 * calcular tambem.
 *
 * Da esquerda para a direita, porque cada mes parte do saldo do anterior.
 */
export async function remainingEdits(file: Uint8Array): Promise<Edit[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(file) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  const row = ws ? remainingRow(ws) : null;
  if (row === null) return [];

  const fresh = new Map<string, number>();
  const lookup = (ref: string): number | null => {
    const known = fresh.get(ref);
    if (known !== undefined) return known;
    const cell = ws.getCell(ref);
    // Para o Excel uma celula vazia vale zero numa conta.
    return cell.value === null ? 0 : numericValue(cell);
  };

  const edits: Edit[] = [];
  for (let c = FIRST_MONTH_COL; c <= LAST_MONTH_COL; c += 1) {
    const cell = ws.getCell(row, c);
    // O getter resolve as formulas partilhadas; num valor simples e undefined.
    const formula = (cell as unknown as { formula?: unknown }).formula;
    if (typeof formula !== "string") continue;

    const value = evaluateFormula(formula, lookup);
    if (value === null) continue;
    fresh.set(cell.address, value);

    const cached = numericValue(cell);
    // Abaixo disto e ruido da virgula flutuante, e a celula nao se toca.
    if (cached !== null && Math.abs(value - cached) < 1e-6) continue;
    edits.push({ ref: cell.address, delta: value - (cached ?? 0), mode: "value" });
  }
  return edits;
}
