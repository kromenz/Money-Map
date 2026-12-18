import type { ChartPoint, DividendItem, Holding } from "@/types/t212";

export type WeightedHolding = Holding & { weight: number | null };

/** O peso e so apresentacao: o dinheiro ja veio somado do servidor. */
export function withWeights(holdings: Holding[]): WeightedHolding[] {
  const total = holdings.reduce((acc, h) => acc + Number(h.currentValue), 0);

  return holdings.map((h) => ({
    ...h,
    weight: total === 0 ? null : Number(h.currentValue) / total,
  }));
}

export type ChartDatum = {
  date: string;
  invested: number | null;
  deposited: number | null;
  marketValue: number | null;
  totalValue: number | null;
};

// == null e nao === null: um backend que ainda nao foi reiniciado nao manda os
// campos novos, e undefined tem de dar o mesmo buraco que null.
const num = (value: string | null | undefined) => (value == null ? null : Number(value));

/**
 * Null continua null. Trocar por zero fazia a linha cair a pique ate ao eixo
 * nos dias em que a app nao correu, e um buraco de medicao passava a parecer
 * uma perda total.
 */
export function chartData(points: ChartPoint[]): ChartDatum[] {
  return points.map((p) => ({
    date: p.date,
    invested: num(p.invested),
    deposited: num(p.deposited),
    marketValue: num(p.marketValue),
    totalValue: num(p.totalValue),
  }));
}

export function dividendsByMonth(
  items: DividendItem[],
  year: number
): { month: number; total: number }[] {
  const totals = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, total: 0 }));

  for (const item of items) {
    if (!item.paidOn.startsWith(String(year))) continue;
    const month = Number(item.paidOn.slice(5, 7));
    totals[month - 1].total += Number(item.amountInEuro);
  }

  return totals;
}

const whole = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 0 });
const fraction = new Intl.NumberFormat("en-IE", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

/**
 * Sem casas nas accoes completas (30), quatro nas fraccoes (2.1327). Sem
 * sinal: a T212 manda as vendas com quantidade negativa, e quem diz o sentido
 * e a coluna do lado.
 */
export function formatQuantity(quantity: string): string {
  const n = Math.abs(Number(quantity));
  return (Number.isInteger(n) ? whole : fraction).format(n);
}

/**
 * "AAPL_US_EQ" -> "AAPL", "ASMLa_EQ" -> "ASML". A T212 junta ao simbolo o
 * mercado: "_US", ou uma letra minuscula nas bolsas europeias.
 */
export function tickerSymbol(ticker: string): string {
  if (!ticker.endsWith("_EQ")) return ticker;
  const base = ticker.slice(0, -3);
  const symbol = base.endsWith("_US") ? base.slice(0, -3) : base.replace(/[a-z]$/, "");
  return symbol.replaceAll("_", ".");
}

/** O ganho ou perda sobre o que a posicao custou. */
export function plRatio(h: Holding): number | null {
  const cost = Number(h.totalCost);
  return cost === 0 ? null : Number(h.unrealizedPl) / cost;
}

/** As `top` maiores posicoes e o resto junto, em fraccao do valor total. */
export function allocation(
  holdings: Holding[],
  top: number
): { label: string; weight: number }[] {
  const values = holdings
    .map((h) => ({ label: h.name || tickerSymbol(h.ticker), value: Number(h.currentValue) }))
    .sort((a, b) => b.value - a.value);
  const total = values.reduce((acc, v) => acc + v.value, 0);
  if (total === 0) return [];

  const rest = values.slice(top);
  const slices = values.slice(0, top).map((v) => ({ label: v.label, weight: v.value / total }));
  if (rest.length > 0) {
    slices.push({
      label: rest.length === 1 ? "1 other" : `${rest.length} others`,
      weight: rest.reduce((acc, v) => acc + v.value, 0) / total,
    });
  }
  return slices;
}
