/**
 * Datas como o Excel as guarda: numero de dias, no sistema de 1900.
 *
 * O dia 1 e 1900-01-01. O Excel herdou do Lotus 1-2-3 um 29 de fevereiro de
 * 1900 que nunca existiu, por isso a partir de 1900-03-01 (o 61) cada numero
 * vai um a frente da conta verdadeira. Contar a partir de 1899-12-30 ja da
 * esse salto; antes de marco conta-se a partir de 1899-12-31.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isoOf(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

/** YYYY-MM-DD -> numero de serie do Excel. Lanca se nao for uma data real. */
export function excelSerial(isoDate: string): number {
  const m = ISO_DATE.exec(isoDate);
  if (!m) throw new Error(`Data invalida: ${isoDate}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);

  // setUTCFullYear e nao Date.UTC, que le os anos 0..99 como 1900..1999. Os
  // dois aceitam 2026-02-30 e passam-no a 2 de marco; uma data assim e um erro
  // de quem a escreveu, e a verificacao a seguir apanha-o.
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day);
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new Error(`Data invalida: ${isoDate}`);
  }
  if (year < 1900) throw new Error(`Data anterior a 1900: ${isoDate}`);

  const beforeMarch1900 = year === 1900 && month < 3;
  const epoch = beforeMarch1900 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
  return Math.round((utc.getTime() - epoch) / DAY_MS);
}

/**
 * A data de um gasto registado sem dia escolhido: hoje, se o mes em causa e o
 * de hoje; senao, o dia 1 desse mes. `today` e YYYY-MM-DD.
 */
export function defaultEntryDate(year: number, month: number, today: string): string {
  if (today.slice(0, 7) === `${String(year).padStart(4, "0")}-${pad2(month)}`) {
    return today;
  }
  return isoOf(year, month, 1);
}

/** O ultimo dia do mes, em YYYY-MM-DD. `month` vai de 1 a 12. */
export function lastDayOfMonth(year: number, month: number): string {
  // Dia 0 do mes seguinte e o ultimo deste.
  const d = new Date(0);
  d.setUTCFullYear(year, month, 0);
  return isoOf(year, month, d.getUTCDate());
}
