import type { Holding, Snapshot } from "@/types/t212";
import { lastDayOfMonth } from "./excel-date";
import { depositedAt } from "./projection";
import { tickerSymbol } from "./t212-metrics";

/** As linhas a partir das quais um numero vira aviso. Passar, nao tocar. */
export const LIMITS = { position: 0.2, topThree: 0.5, currency: 0.8 } as const;

export type RiskWarning = {
  kind: "position" | "top-three" | "currency";
  message: string;
  /** So nos avisos de moeda: qual delas passou a linha. */
  currency?: string;
};

export type RiskReport = {
  /** A maior posicao, em fraccao do valor de mercado. */
  largest: { label: string; weight: number } | null;
  /** As tres maiores juntas (ou todas, se forem menos de tres). */
  topThree: number | null;
  /** A parte de cada moeda, da maior para a menor. */
  currencies: { currency: string; weight: number }[];
  /** A parte da conta que esta em caixa, sem investir. */
  cashShare: number | null;
  warnings: RiskWarning[];
  /** Os nomes das posicoes de saida, deixadas fora dos pesos. */
  excluded: string[];
};

const HOME = "EUR";
const UNKNOWN = "Unknown";

// A T212 cota as accoes de Londres em pence (GBX). O risco cambial e o da
// libra: separa-las fazia duas fatias da mesma moeda.
const currencyOf = (h: Holding) => {
  const code = h.currency.trim().toUpperCase();
  if (code === "") return UNKNOWN;
  return code === "GBX" ? "GBP" : code;
};

const pct = (weight: number) => `${Math.round(weight * 100)}%`;

export type Position = { ticker: string; label: string; currency: string; value: number };

/** As posicoes com nome, moeda e valor prontos a somar, da maior para a menor. */
export function positionsOf(holdings: Holding[]): Position[] {
  return holdings
    .map((h) => ({
      ticker: h.ticker,
      label: h.name || tickerSymbol(h.ticker),
      currency: currencyOf(h),
      value: Number(h.currentValue),
    }))
    .sort((a, b) => b.value - a.value);
}

/** A parte de cada grupo no mercado, da maior para a menor. Vazio sem mercado. */
export function weightsBy<K>(
  positions: Position[],
  market: number,
  keyOf: (p: Position) => K
): [K, number][] {
  if (!(market > 0)) return [];
  const byKey = new Map<K, number>();
  for (const p of positions) {
    byKey.set(keyOf(p), (byKey.get(keyOf(p)) ?? 0) + p.value);
  }
  return [...byKey]
    .map(([key, value]): [K, number] => [key, value / market])
    .sort((a, b) => b[1] - a[1]);
}

/** A conta da concentracao. Recebe as posicoes ja ordenadas por positionsOf. */
export function concentration(positions: Position[]) {
  const market = positions.reduce((acc, p) => acc + p.value, 0);
  const some = market > 0;

  return {
    market,
    largest: some ? { label: positions[0].label, weight: positions[0].value / market } : null,
    topThree: some ? positions.slice(0, 3).reduce((acc, p) => acc + p.value, 0) / market : null,
    currencies: weightsBy(positions, market, (p) => p.currency).map(([currency, weight]) => ({
      currency,
      weight,
    })),
  };
}

/**
 * O que a carteira tem de concentrado, lido das posicoes que a pagina ja tem.
 *
 * Os pesos sao sobre o valor de mercado (a soma das posicoes), nao sobre o
 * total da conta: a pergunta da concentracao e "do que esta investido, quanto
 * depende de uma coisa so". O dinheiro parado tem a sua propria linha.
 *
 * A moeda e a do instrumento. Um ETF mundial cotado em euros conta como euro,
 * mesmo com accoes americanas la dentro -- e o que a corretora sabe dizer.
 *
 * As posicoes de saida (leaving, por ticker) nao entram nos pesos. A parte em
 * caixa e da conta e nao muda com elas.
 */
export function riskChecks(
  holdings: Holding[],
  snapshot: Snapshot | null,
  leaving: ReadonlySet<string> = new Set()
): RiskReport {
  const total = snapshot ? Number(snapshot.totalValue) : 0;
  const cashShare = snapshot && total > 0 ? Number(snapshot.cash) / total : null;

  const all = positionsOf(holdings);
  const excluded = all.filter((p) => leaving.has(p.ticker)).map((p) => p.label);
  const { largest, topThree, currencies } = concentration(
    all.filter((p) => !leaving.has(p.ticker))
  );

  if (largest === null || topThree === null) {
    return { largest: null, topThree: null, currencies: [], cashShare, warnings: [], excluded };
  }

  const warnings: RiskWarning[] = [];

  if (largest.weight > LIMITS.position) {
    warnings.push({
      kind: "position",
      message: `${largest.label} is ${pct(largest.weight)} of the portfolio, above the ${pct(LIMITS.position)} line.`,
    });
  }
  if (topThree > LIMITS.topThree) {
    warnings.push({
      kind: "top-three",
      message: `The three largest positions are ${pct(topThree)} of the portfolio, above the ${pct(LIMITS.topThree)} line.`,
    });
  }
  for (const { currency, weight } of currencies) {
    if (currency === HOME || currency === UNKNOWN || weight <= LIMITS.currency) continue;
    warnings.push({
      kind: "currency",
      currency,
      message: `${pct(weight)} of the portfolio is in ${currency}, above the ${pct(LIMITS.currency)} line.`,
    });
  }

  return { largest, topThree, currencies, cashShare, warnings, excluded };
}

/**
 * Depositos menos levantamentos desde o fim do mes anterior. Negativo quando
 * saiu mais do que entrou; null quando ainda nao ha serie de depositos.
 */
export function depositedThisMonth(
  rows: { date: string; deposited: number | null }[],
  today: string
): number | null {
  const now = depositedAt(rows, today);
  if (now === null) return null;

  const index = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 2;
  const before = depositedAt(rows, lastDayOfMonth(Math.floor(index / 12), (index % 12) + 1));

  return now - (before ?? 0);
}
