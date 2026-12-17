import { unzipSync, zipSync } from "fflate";
import { locateCells } from "./sheet-locate";
import { remainingEdits } from "./sheet-remaining";
import { applyEdits, type Edit } from "./sheet-write";
import { appendTableRows, type TableRowInput } from "./table-write";
import { tableModeParts, typedValueReason } from "./pending-check";
import type { WorkbookParts } from "./xlsx-parts";
import type { NewExpense } from "@/types/expense";

const SHEET = "xl/worksheets/sheet1.xml";
const WORKBOOK = "xl/workbook.xml";
const CALC_CHAIN = "xl/calcChain.xml";
const CONTENT_TYPES = "[Content_Types].xml";
const WORKBOOK_RELS = "xl/_rels/workbook.xml.rels";

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const encode = (s: string) => new TextEncoder().encode(s);

/**
 * O workbook.xml nao tem exactamente uma folha.
 *
 * SHEET aponta sempre para xl/worksheets/sheet1.xml, e locateCells resolve a
 * celula por wb.worksheets[0] -- a ordem dos separadores, via relacoes. Os
 * dois coincidem hoje porque a folha so tem um separador, mas nada o garante:
 * se um separador novo for acrescentado e ordenar primeiro, locateCells
 * encontraria a celula numa folha e applyExpenses escrevia noutra parte do
 * zip. A rede do import (verificacao de totais, 422 se nao baterem) apanhava
 * isto sempre, mas so depois de gravar no disco. Falhar aqui, antes de tocar
 * em nada, e mais cedo e mais claro.
 */
export class MultiSheetError extends Error {}

/**
 * A celula do gasto, num livro com a tabela Transactions, tem um valor escrito
 * a mao em vez do SUMIFS. A linha entrava na tabela e a grelha nao a somava.
 *
 * O checkBatch ja tira estas entradas do lote antes de chegar aqui; isto e a
 * rede, para nunca se escrever metade.
 */
export class TypedCellError extends Error {
  readonly cell: string;
  /** O nome da categoria. Nao `name`, que e o do proprio Error. */
  readonly category: string;
  readonly monthLabel: string;

  constructor(year: number, cell: string, category: string, monthLabel: string) {
    super(typedValueReason(year, cell, category, monthLabel));
    this.cell = cell;
    this.category = category;
    this.monthLabel = monthLabel;
  }
}

function assertSingleWorksheet(workbookXml: string): void {
  const count = (workbookXml.match(/<sheet\b/g) ?? []).length;
  if (count !== 1) {
    throw new MultiSheetError(
      `O workbook tem ${count} folhas, esperava-se exactamente 1`
    );
  }
}

/**
 * O Excel recalcula tudo ao abrir.
 *
 * Depois de mexer numa celula, todos os valores em cache que dependem dela --
 * a coluna O dos totais anuais, o Potential to Save, as series dos graficos --
 * ficam desactualizados. Isto faz o Excel recalcula-los, portanto o utilizador
 * nunca ve um numero velho. Nao afecta o import: o parser so le as colunas C..N,
 * que esta reescrita ja deixa correctas.
 */
function withFullCalc(workbookXml: string): string {
  if (/<calcPr[^>]*fullCalcOnLoad="1"/.test(workbookXml)) return workbookXml;
  if (/<calcPr\b/.test(workbookXml)) {
    return workbookXml.replace(/<calcPr\b([^>]*?)\s*\/>/, '<calcPr$1 fullCalcOnLoad="1"/>');
  }
  return workbookXml.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
}

/**
 * O calcChain descreve a ordem de calculo celula a celula. Deixa-lo
 * desactualizado depois de mexer numa formula e a causa classica do aviso de
 * ficheiro corrompido. O Excel reconstroi-o sozinho.
 */
function dropCalcChain(types: string): string {
  return types.replace(/<Override[^>]*calcChain[^>]*\/>/g, "");
}

/**
 * O workbook.xml.rels tem uma Relationship a apontar para o calcChain.xml que
 * acabamos de apagar. Deixa-la la e uma referencia pendente -- viola o OPC e e
 * o gatilho classico do aviso "encontramos um problema com algum conteudo" do
 * Excel ao abrir. O match e pelo Type, nao pelo Id: o Id (ex.: rId6) e
 * incidental a este workbook e pode ser outro noutro ficheiro. Sem
 * calcChain.xml no zip nao ha nenhuma Relationship a apagar, e a funcao nao
 * mexe em mais nada -- os outros ids nao precisam de ser contiguos.
 */
function dropCalcChainRel(rels: string): string {
  return rels.replace(/<Relationship[^>]*Type="[^"]*\/calcChain"[^>]*\/>/g, "");
}

/**
 * Fecha a escrita: o Excel recalcula ao abrir, e o calcChain sai com o
 * override e a relacao. Comum aos dois modos.
 */
function finish(files: Record<string, Uint8Array>): Uint8Array {
  if (files[WORKBOOK]) files[WORKBOOK] = encode(withFullCalc(decode(files[WORKBOOK])));
  if (files[CONTENT_TYPES]) {
    files[CONTENT_TYPES] = encode(dropCalcChain(decode(files[CONTENT_TYPES])));
  }
  if (files[WORKBOOK_RELS]) {
    files[WORKBOOK_RELS] = encode(dropCalcChainRel(decode(files[WORKBOOK_RELS])));
  }
  delete files[CALC_CHAIN];

  return zipSync(files);
}

/**
 * Refaz a cache da linha "Monthly remaining" com os totais ja actualizados, que
 * e de onde o dashboard le o "Left to spend". Comum aos dois modos.
 */
async function refreshRemaining(
  files: Record<string, Uint8Array>,
  gridPath: string
): Promise<void> {
  const edits = await remainingEdits(zipSync(files));
  if (edits.length === 0) return;
  files[gridPath] = encode(applyEdits(decode(files[gridPath]), edits));
}

/**
 * Modo tabela: cada gasto e uma linha nova da tabela Transactions, e na grelha
 * so muda a cache.
 *
 * A grelha soma a tabela com SUMIFS, que o Excel recalcula ao abrir. Mas o
 * import le os valores em cache e nao recalcula nada: sem actualizar a cache
 * da celula, do subtotal e do total da seccao, o import seguinte via os totais
 * antigos. As tres edicoes sao em modo `value` -- a formula fica, so o `<v>`
 * muda. Duas entradas para a mesma celula somam-se, porque cada edicao le a
 * cache que a anterior deixou.
 *
 * Tudo e localizado e verificado antes de se mexer em qualquer parte: uma
 * celula escrita a mao (sem SUMIFS) lanca TypedCellError e nada se escreve.
 */
async function applyToTable(
  file: Uint8Array,
  files: Record<string, Uint8Array>,
  parts: WorkbookParts,
  expenses: NewExpense[]
): Promise<Uint8Array> {
  const { grid, transactions } = parts;
  const sheetPath = transactions.sheet.path;
  const tablePath = transactions.tablePath;
  if (!files[grid.path]) throw new Error(`O .xlsx nao tem ${grid.path}`);
  if (!files[sheetPath]) throw new Error(`O .xlsx nao tem ${sheetPath}`);

  const rows: TableRowInput[] = [];
  const edits: Edit[] = [];
  for (const expense of expenses) {
    // Sobre o ficheiro original: a grelha nao ganha nem perde linhas.
    const found = await locateCells(file, expense);
    if (found.sumsTable === false) {
      throw new TypedCellError(
        Number(expense.date.slice(0, 4)),
        found.cell,
        expense.name,
        found.monthLabel
      );
    }

    rows.push({
      date: expense.date,
      monthLabel: found.monthLabel,
      category: expense.name,
      description: expense.note,
      amount: expense.amount,
    });

    edits.push({ ref: found.cell, delta: expense.amount, mode: "value" });
    if (found.groupSubtotal) {
      edits.push({ ref: found.groupSubtotal, delta: expense.amount, mode: "value" });
    }
    if (found.sectionTotal) {
      edits.push({ ref: found.sectionTotal, delta: expense.amount, mode: "value" });
    }
  }

  const written = appendTableRows(decode(files[sheetPath]), decode(files[tablePath]), rows);
  files[sheetPath] = encode(written.sheetXml);
  files[tablePath] = encode(written.tableXml);
  files[grid.path] = encode(applyEdits(decode(files[grid.path]), edits));
  await refreshRemaining(files, grid.path);

  return finish(files);
}

/**
 * Escreve os gastos na folha e devolve os bytes do .xlsx novo.
 *
 * Dois modos, pelo que o livro tem:
 * - **tabela** (2026 em diante, ha uma tabela `Transactions`): cada gasto e uma
 *   linha da tabela, e a grelha so actualiza a cache (applyToTable);
 * - **antigo** (sem a tabela): o gasto entra na formula da celula, como sempre.
 *   So este modo exige um separador unico.
 *
 * Todas as partes do zip que nao sejam as que se escrevem (a grelha, e no modo
 * tabela o separador e a parte da tabela), o workbook, o calcChain, o
 * Content_Types e o workbook.xml.rels saem exactamente como entraram -- em
 * particular os graficos, que uma regravacao com ExcelJS destruiria.
 */
export async function applyExpenses(
  file: Uint8Array,
  expenses: NewExpense[]
): Promise<Uint8Array> {
  const files = unzipSync(file);
  if (!files[WORKBOOK]) throw new Error("O .xlsx nao tem xl/workbook.xml");

  const parts = tableModeParts(files);
  if (parts !== null) return applyToTable(file, files, parts, expenses);

  if (!files[SHEET]) throw new Error("O .xlsx nao tem xl/worksheets/sheet1.xml");
  assertSingleWorksheet(decode(files[WORKBOOK]));

  const edits: Edit[] = [];
  for (const expense of expenses) {
    // Localiza-se sempre sobre o ficheiro original: as linhas nao se movem, e
    // so mudam valores.
    const found = await locateCells(file, expense);
    // A etiqueta so na celula da categoria: os subtotais escrevem-se em modo
    // valor, que nao tem formula onde a por, e repeti-la la seria ruido.
    edits.push({
      ref: found.cell,
      delta: expense.amount,
      mode: "formula",
      note: expense.note,
    });
    if (found.groupSubtotal) {
      edits.push({ ref: found.groupSubtotal, delta: expense.amount, mode: "value" });
    }
    if (found.sectionTotal) {
      edits.push({ ref: found.sectionTotal, delta: expense.amount, mode: "value" });
    }
  }

  files[SHEET] = encode(applyEdits(decode(files[SHEET]), edits));
  await refreshRemaining(files, SHEET);

  return finish(files);
}
