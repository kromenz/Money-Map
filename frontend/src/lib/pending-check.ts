import { unzipSync } from "fflate";
import { locateCells, SheetTargetError } from "./sheet-locate";
import { resolveWorkbookParts, type WorkbookParts } from "./xlsx-parts";
import type { YearBatch } from "./pending-plan";

export type RejectedEntry = { id: string; reason: string };

export type CheckedBatch = {
  /** O mesmo lote, so com as entradas que a folha tem onde por. */
  ready: YearBatch;
  rejected: RejectedEntry[];
};

/**
 * A mesma frase da ponte do Trading 212 (app/api/bridge/flush/route.ts), para
 * as duas falhas se lerem da mesma maneira no ecra.
 */
export function missingRowReason(
  year: number,
  missing: { section: string; group: string; name: string }
): string {
  const where = missing.group === "" ? missing.section : `${missing.section} › ${missing.group}`;
  return `the ${year} sheet has no "${missing.name}" row under ${where}`;
}

/**
 * A celula do gasto tem um valor escrito a mao em vez do SUMIFS que soma a
 * tabela. A linha ia para a tabela e a grelha nunca a via, por isso o gasto
 * fica na fila ate o utilizador passar esse valor para a tabela.
 */
export function typedValueReason(
  year: number,
  cell: string,
  name: string,
  monthLabel: string
): string {
  return `the ${year} sheet has a typed value in ${cell} (${name}, ${monthLabel}); move it to Transactions`;
}

/**
 * As partes do livro, se ele tem a tabela Transactions (modo tabela); null no
 * livro antigo.
 *
 * Um livro sem nenhuma parte em xl/tables/ e antigo sem mais perguntas: nao se
 * resolvem as relacoes, e o livro antigo comporta-se exactamente como antes,
 * incluindo os erros que da (o MultiSheetError do applyExpenses, por exemplo).
 */
export function tableModeParts(files: Record<string, Uint8Array>): WorkbookParts | null {
  if (!Object.keys(files).some((name) => name.startsWith("xl/tables/"))) return null;
  const parts = resolveWorkbookParts(files);
  return parts.transactions === null ? null : parts;
}

/**
 * Separa as entradas de um ano entre as que a folha consegue receber e as que
 * nao consegue.
 *
 * Existe porque o applyExpenses aplica o lote todo ou nada: uma so categoria
 * que a folha ja nao tem prendia o ano inteiro na fila, para sempre, sem dizer
 * qual era. Com o telemovel a mandar gastos de um catalogo que pode estar
 * desactualizado, isso deixava de ser raro.
 *
 * So a falta da linha e culpa da entrada -- e o unico SheetTargetError com
 * `missing`. Tudo o resto (ficheiro ilegivel, sem cabecalho, sem folha) e
 * defeito do ficheiro e sobe, para o ano falhar com uma razao so. Rejeitar
 * cada entrada nesses casos convidava o utilizador a descartar gastos bons.
 *
 * Num livro com a tabela Transactions, tambem e culpa da entrada a celula
 * escrita a mao (sem o SUMIFS): o applyExpenses recusa-a, e a frase diz qual
 * celula mudar. Num livro antigo isto nao se verifica.
 *
 * Localiza-se sobre o ficheiro original, como no applyExpenses: as linhas nao
 * se movem ao escrever, so os valores.
 */
export async function checkBatch(
  file: Uint8Array,
  batch: YearBatch
): Promise<CheckedBatch> {
  const ready: YearBatch = { year: batch.year, ids: [], expenses: [] };
  const rejected: RejectedEntry[] = [];
  if (batch.ids.length === 0) return { ready, rejected };

  const tableMode = tableModeParts(unzipSync(file)) !== null;

  for (let i = 0; i < batch.ids.length; i += 1) {
    const expense = batch.expenses[i];
    try {
      const found = await locateCells(file, expense);
      if (tableMode && found.sumsTable === false) {
        rejected.push({
          id: batch.ids[i],
          reason: typedValueReason(batch.year, found.cell, expense.name, found.monthLabel),
        });
        continue;
      }
    } catch (err) {
      if (err instanceof SheetTargetError && err.missing) {
        rejected.push({ id: batch.ids[i], reason: missingRowReason(batch.year, err.missing) });
        continue;
      }
      throw err;
    }
    ready.ids.push(batch.ids[i]);
    ready.expenses.push(expense);
  }

  return { ready, rejected };
}
