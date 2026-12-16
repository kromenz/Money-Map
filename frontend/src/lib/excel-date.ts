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

/** O mes de uma data YYYY-MM-DD, de 1 a 12. */
export function monthOfIso(iso: string): number {
  return Number(iso.slice(5, 7));
}

/**
 * YYYY-MM-DD -> a meia-noite local desse dia, que e o que o calendario usa.
 * Nao se usa new Date(iso): esse le o texto como UTC, e a oeste de Greenwich
 * dava o dia anterior.
 */
export function isoToLocalDate(iso: string): Date {
  return new Date(Number(iso.slice(0, 4)), monthOfIso(iso) - 1, Number(iso.slice(8, 10)));
}

/** E um dia que existe, e cai neste ano e neste mes? */
export function isEntryDate(date: unknown, year: number, month: number): date is string {
  if (typeof date !== "string" || !ISO_DATE.test(date)) return false;
  if (date.slice(0, 7) !== isoOf(year, month, 1).slice(0, 7)) return false;
  const day = Number(date.slice(8, 10));
  return day >= 1 && date <= lastDayOfMonth(year, month);
}

/**
 * A data em vigor no painel de registo: a escolhida, se for do ano em vista.
 * Senao (nada escolhido, ou trocou-se de ano), hoje, ou o dia 1 do mes actual
 * se o ano em vista e outro.
 */
export function entryDateFor(chosen: string | null, year: number, today: string): string {
  if (chosen !== null && Number(chosen.slice(0, 4)) === year) return chosen;
  return defaultEntryDate(year, monthOfIso(today), today);
}
