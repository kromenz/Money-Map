import { lastDayOfMonth } from "./excel-date";

export const SCENARIOS = ["cautious", "base", "optimistic"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export const HORIZONS = [5, 10, 20, 30] as const;
export type Horizon = (typeof HORIZONS)[number];

export type ProjectionSettings = {
  years: Horizon;
  /** null = usar a media dos depositos; um numero e a escolha do utilizador. */
  monthly: number | null;
  /** Taxas anuais em fraccao: 0.05 e 5%. */
  rates: Record<Scenario, number>;
};

export const DEFAULT_SETTINGS: ProjectionSettings = {
  years: 10,
  monthly: null,
  rates: { cautious: 0.02, base: 0.05, optimistic: 0.08 },
};

// Tectos, nao opinioes: existem para um zero a mais num campo nao esticar o
// eixo ate aos milhares de milhoes nem dar Infinity ao fim de trinta anos.
export const MAX_RATE = 0.3;
export const MAX_MONTHLY = 1_000_000;

const clamp = (n: number, max: number) => (Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0);

export const clampRate = (n: number) => clamp(n, MAX_RATE);
export const clampMonthly = (n: number) => clamp(n, MAX_MONTHLY);

export type ProjectionPoint = { year: number; contributed: number } & Record<Scenario, number>;

/**
 * Tres curvas de juro composto a partir de `start`, um ponto por ano.
 *
 * A conta e mensal -- o valor cresce um doze avos da taxa anual e so depois
 * entra a contribuicao, no fim do mes. Por isso um ano sem contribuicoes da
 * exactamente a taxa anual, e o dinheiro posto num mes so rende no seguinte.
 *
 * `contributed` e a linha de referencia: o valor de hoje mais tudo o que se
 * pos, sem rendimento nenhum. A distancia de cada curva a ela e o que esse
 * cenario atribui ao mercado.
 */
export function project(
  start: number,
  monthly: number,
  rates: Record<Scenario, number>,
  years: number
): ProjectionPoint[] {
  const value = { cautious: start, base: start, optimistic: start };
  const growth = {
    cautious: (1 + rates.cautious) ** (1 / 12),
    base: (1 + rates.base) ** (1 / 12),
    optimistic: (1 + rates.optimistic) ** (1 / 12),
  };

  const points: ProjectionPoint[] = [{ year: 0, contributed: start, ...value }];

  for (let year = 1; year <= years; year += 1) {
    for (let month = 0; month < 12; month += 1) {
      for (const s of SCENARIOS) value[s] = value[s] * growth[s] + monthly;
    }
    points.push({ year, contributed: start + monthly * 12 * year, ...value });
  }

  return points;
}

type DepositRow = { date: string; deposited: number | null };

/** O depositado liquido conhecido no fim de `day`; null antes do primeiro valor. */
export function depositedAt(rows: DepositRow[], day: string): number | null {
  let found: number | null = null;
  for (const row of rows) {
    if (row.date > day) break;
    if (row.deposited !== null) found = row.deposited;
  }
  return found;
}

/**
 * A media dos depositos liquidos dos ultimos meses completos -- o mes de
 * `today` fica de fora, porque ainda vai a meio.
 *
 * Um mes so conta se a serie ja existia no fim dele: uma conta aberta ha dois
 * meses divide por dois, nao por seis, senao a media saia a um terco do que
 * realmente se pos. Nunca e negativa: quem levantou mais do que depositou nao
 * tem uma "contribuicao" para projectar.
 */
export function averageMonthlyDeposit(rows: DepositRow[], today: string, months = 6): number {
  const current = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const monthEnd = (index: number) => lastDayOfMonth(Math.floor(index / 12), (index % 12) + 1);

  let total = 0;
  let counted = 0;

  for (let index = current - months; index < current; index += 1) {
    const end = depositedAt(rows, monthEnd(index));
    if (end === null) continue;

    total += end - (depositedAt(rows, monthEnd(index - 1)) ?? 0);
    counted += 1;
  }

  return counted === 0 ? 0 : Math.max(0, total / counted);
}

/**
 * Os ajustes guardados no browser. Campo a campo: o que nao se le volta ao
 * valor de inicio sem deitar fora o resto, e o que se le fica dentro dos
 * tectos -- o localStorage e do utilizador e pode ter la qualquer coisa.
 */
export function parseSettings(raw: string | null): ProjectionSettings {
  let saved: unknown;
  try {
    saved = raw === null ? null : JSON.parse(raw);
  } catch {
    saved = null;
  }
  if (typeof saved !== "object" || saved === null) return DEFAULT_SETTINGS;

  const { years, monthly, rates } = saved as Record<string, unknown>;
  const savedRates = (typeof rates === "object" && rates !== null ? rates : {}) as Record<
    string,
    unknown
  >;
  const rate = (s: Scenario) =>
    typeof savedRates[s] === "number" ? clampRate(savedRates[s]) : DEFAULT_SETTINGS.rates[s];

  return {
    years: HORIZONS.includes(years as Horizon) ? (years as Horizon) : DEFAULT_SETTINGS.years,
    monthly: typeof monthly === "number" ? clampMonthly(monthly) : null,
    rates: { cautious: rate("cautious"), base: rate("base"), optimistic: rate("optimistic") },
  };
}
