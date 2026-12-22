import type { ChartDatum } from "./t212-metrics";
import { lastDayOfMonth } from "./excel-date";
import { MONTH_NAMES } from "./format";

/** Os periodos do grafico dos investimentos, do mais curto para o mais longo. */
export const CHART_RANGES = ["1W", "1M", "3M", "6M", "1Y", "All"] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

const MONTHS: Partial<Record<ChartRange, number>> = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12 };

const DAY_MS = 24 * 60 * 60 * 1000;
// Ate aqui as marcas do eixo sao dias; dai para cima, meses.
const DAY_TICKS_UP_TO = 120;

// As datas sao dias sem hora: tudo em UTC, para a mudanca da hora nao fazer um
// dia com 23 horas nem empurrar uma marca para a vespera.
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** O primeiro dia do periodo que acaba em `today`; null quando e desde sempre. */
export function rangeStart(range: ChartRange, today: string): string | null {
  if (range === "All") return null;
  if (range === "1W") return isoDay(Date.parse(today) - 7 * DAY_MS);

  const total = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 - MONTHS[range]!;
  const last = lastDayOfMonth(Math.floor(total / 12), (total % 12) + 1);
  // 31 de marco menos um mes nao existe: fica o ultimo dia de fevereiro.
  const day = today.slice(8, 10);
  return day > last.slice(8, 10) ? last : `${last.slice(0, 8)}${day}`;
}

export type RangePoint = ChartDatum & { time: number };

/**
 * Os pontos de um periodo, prontos para um eixo de tempo.
 *
 * O investido e o depositado sao funcoes em degrau: entram no periodo com o
 * valor que ja traziam e seguem ate hoje. Os valores medidos (mercado e total
 * da conta) nunca se arrastam, e entre dois dias medidos que nao sao seguidos
 * entra um ponto vazio, para o grafico nao os ligar por cima de dias que
 * ninguem mediu.
 */
export function rangeSeries(points: ChartDatum[], range: ChartRange, today: string): RangePoint[] {
  if (points.length === 0) return [];

  const start = rangeStart(range, today);
  const before = start === null ? [] : points.filter((p) => p.date < start);
  const inside = start === null ? points : points.filter((p) => p.date >= start);

  const rows: ChartDatum[] = [];
  const last = before.at(-1);
  let invested = last?.invested ?? null;
  let deposited = last?.deposited ?? null;

  // Um dia que so existe para segurar os degraus: sem medicao nenhuma.
  const filler = (date: string): ChartDatum => ({
    date,
    invested,
    deposited,
    marketValue: null,
    totalValue: null,
  });

  if (start !== null && before.length > 0 && inside[0]?.date !== start) {
    rows.push(filler(start));
  }

  for (const point of inside) {
    const prev = rows.at(-1);
    if (prev && prev.marketValue !== null && point.marketValue !== null) {
      const dayAfter = isoDay(Date.parse(prev.date) + DAY_MS);
      if (dayAfter < point.date) rows.push(filler(dayAfter));
    }
    rows.push(point);
    invested = point.invested;
    deposited = point.deposited;
  }

  if (rows.at(-1)!.date < today) rows.push(filler(today));

  return rows.map((r) => ({ ...r, time: Date.parse(r.date) }));
}

const spanDays = (start: number, end: number) => Math.round((end - start) / DAY_MS);

/**
 * As marcas do eixo: no maximo oito. Dias contados a partir do fim num periodo
 * curto, para hoje ter sempre marca; dias 1 num periodo longo.
 */
export function dateTicks(start: number, end: number): number[] {
  const days = spanDays(start, end);
  if (days === 0) return [end];

  if (days <= DAY_TICKS_UP_TO) {
    const step = Math.ceil(days / 7) * DAY_MS;
    const ticks: number[] = [];
    for (let t = end; t >= start; t -= step) ticks.unshift(t);
    return ticks;
  }

  const firsts: number[] = [];
  const from = new Date(start);
  for (let i = 0; ; i += 1) {
    const t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1);
    if (t > end) break;
    if (t >= start) firsts.push(t);
  }
  const every = Math.ceil(firsts.length / 8);
  return firsts.filter((_, i) => i % every === 0);
}

export function formatTick(time: number, start: number, end: number): string {
  const date = new Date(time);
  const month = MONTH_NAMES[date.getUTCMonth()].slice(0, 3);
  return spanDays(start, end) <= DAY_TICKS_UP_TO
    ? `${date.getUTCDate()} ${month}`
    : `${month} ${isoDay(time).slice(2, 4)}`;
}
