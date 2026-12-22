import type { Sector } from "@/types/ideas";
import type {
  CashFlowItem,
  ChartPoint,
  DividendItem,
  Holding,
  OrderItem,
  Overview,
  Snapshot,
  SyncReport,
  SyncStatus,
} from "@/types/t212";
import { cents, daysBefore, isoDay } from "./rand";

type Position = {
  ticker: string;
  isin: string;
  name: string;
  currency: "EUR" | "USD";
  sector: Sector;
  quantity: number;
  /** Na moeda do instrumento. */
  averagePrice: number;
  price: number;
  /** Dividendo por acao e os meses (1 = Janeiro) em que e pago. */
  dividend?: { perShare: number; months: number[] };
};

// Empresas e fundos verdadeiros, porque sao publicos e dao logotipos e setores
// reconheciveis. As quantidades, os precos e os dividendos sao inventados.
const POSITIONS: Position[] = [
  { ticker: "VWCEd_EQ", isin: "IE00BK5BQT80", name: "Vanguard FTSE All-World (Acc)", currency: "EUR", sector: "Broad ETF", quantity: 28, averagePrice: 108.4, price: 131.2 },
  { ticker: "MSFT_US_EQ", isin: "US5949181045", name: "Microsoft", currency: "USD", sector: "Information Technology", quantity: 6, averagePrice: 390, price: 455, dividend: { perShare: 0.83, months: [3, 6, 9, 12] } },
  { ticker: "AAPL_US_EQ", isin: "US0378331005", name: "Apple", currency: "USD", sector: "Information Technology", quantity: 9, averagePrice: 185, price: 228, dividend: { perShare: 0.25, months: [2, 5, 8, 11] } },
  { ticker: "SXR8d_EQ", isin: "IE00B5BMR087", name: "iShares Core S&P 500 (Acc)", currency: "EUR", sector: "Broad ETF", quantity: 3, averagePrice: 482, price: 561 },
  { ticker: "GOOGL_US_EQ", isin: "US02079K3059", name: "Alphabet (Class A)", currency: "USD", sector: "Communication Services", quantity: 8, averagePrice: 150, price: 182 },
  { ticker: "ASMLa_EQ", isin: "NL0010273215", name: "ASML", currency: "EUR", sector: "Information Technology", quantity: 1.5, averagePrice: 640, price: 705 },
  { ticker: "JPM_US_EQ", isin: "US46625H1005", name: "JPMorgan Chase", currency: "USD", sector: "Financials", quantity: 4, averagePrice: 190, price: 245, dividend: { perShare: 1.25, months: [1, 4, 7, 10] } },
  { ticker: "AMZN_US_EQ", isin: "US0231351067", name: "Amazon", currency: "USD", sector: "Consumer Discretionary", quantity: 4, averagePrice: 170, price: 205 },
  { ticker: "KO_US_EQ", isin: "US1912161007", name: "Coca-Cola", currency: "USD", sector: "Consumer Staples", quantity: 12, averagePrice: 60, price: 66, dividend: { perShare: 0.485, months: [4, 7, 10, 12] } },
  { ticker: "JNJ_US_EQ", isin: "US4781601046", name: "Johnson & Johnson", currency: "USD", sector: "Health Care", quantity: 5, averagePrice: 158, price: 152, dividend: { perShare: 1.24, months: [3, 6, 9, 12] } },
  { ticker: "SIEd_EQ", isin: "DE0007236101", name: "Siemens", currency: "EUR", sector: "Industrials", quantity: 3, averagePrice: 165, price: 190, dividend: { perShare: 5.2, months: [2] } },
  { ticker: "MCp_EQ", isin: "FR0000121014", name: "LVMH", currency: "EUR", sector: "Consumer Discretionary", quantity: 0.8, averagePrice: 720, price: 640, dividend: { perShare: 6.5, months: [4, 12] } },
  { ticker: "SHELLa_EQ", isin: "GB00BP6MXD84", name: "Shell", currency: "EUR", sector: "Energy", quantity: 14, averagePrice: 30, price: 33, dividend: { perShare: 0.33, months: [3, 6, 9, 12] } },
  { ticker: "O_US_EQ", isin: "US7561091049", name: "Realty Income", currency: "USD", sector: "Real Estate", quantity: 8, averagePrice: 55, price: 58, dividend: { perShare: 0.264, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] } },
  { ticker: "LIN_US_EQ", isin: "IE000S9YS762", name: "Linde", currency: "USD", sector: "Materials", quantity: 1, averagePrice: 420, price: 455 },
  { ticker: "IBEe_EQ", isin: "ES0144580Y14", name: "Iberdrola", currency: "EUR", sector: "Utilities", quantity: 30, averagePrice: 11.5, price: 13.2, dividend: { perShare: 0.25, months: [2, 7] } },
];

// Euros por dolar: quando se comprou, em media, e hoje.
const USD_THEN = 0.93;
const USD_NOW = 0.95;
const CASH = 1240.5;
const MONTHLY_DEPOSIT = 400;
const STAGES = ["positions", "summary", "orders", "dividends", "transactions", "bridge"];

const fx = (p: Position, usd: number) => (p.currency === "USD" ? usd : 1);
const cost = (p: Position) => cents(p.quantity * p.averagePrice * fx(p, USD_THEN));
const value = (p: Position) => cents(p.quantity * p.price * fx(p, USD_NOW));

export const DEMO_SECTORS: { ticker: string; sector: Sector }[] = POSITIONS.map((p) => ({
  ticker: p.ticker,
  sector: p.sector,
}));

function holdings(): Holding[] {
  return POSITIONS.map((p) => ({
    ticker: p.ticker,
    isin: p.isin,
    name: p.name,
    currency: p.currency,
    quantity: String(p.quantity),
    averagePricePaid: p.averagePrice.toFixed(2),
    currentPrice: p.price.toFixed(2),
    currentValue: value(p).toFixed(2),
    totalCost: cost(p).toFixed(2),
    unrealizedPl: cents(value(p) - cost(p)).toFixed(2),
    fxImpact: cents(p.quantity * p.averagePrice * (fx(p, USD_NOW) - fx(p, USD_THEN))).toFixed(2),
  }));
}

const INVESTED = cents(POSITIONS.reduce((sum, p) => sum + cost(p), 0));
const MARKET = cents(POSITIONS.reduce((sum, p) => sum + value(p), 0));

/**
 * A carteira de demonstracao. So o estado da sincronizacao muda: o resto e
 * fixo e depende apenas da data de hoje.
 */
export class DemoPortfolio {
  private lastSync: Date;

  constructor(private readonly today: Date) {
    this.lastSync = new Date(today.getTime() - 12 * 60 * 1000);
  }

  overview(): Overview {
    const snapshot: Snapshot = {
      date: isoDay(this.today),
      cash: CASH.toFixed(2),
      invested: INVESTED.toFixed(2),
      marketValue: MARKET.toFixed(2),
      totalValue: cents(MARKET + CASH).toFixed(2),
      realizedPl: "184.20",
      unrealizedPl: cents(MARKET - INVESTED).toFixed(2),
    };
    const status: SyncStatus[] = STAGES.map((kind) => ({
      kind,
      lastRunAt: this.lastSync.toISOString(),
      lastError: null,
      lastSkipped: 0,
    }));
    return { configured: true, snapshot, holdings: holdings(), status, cutoff: null };
  }

  /** Um ano de medicoes diarias que acaba nos numeros do retrato de hoje. */
  chart(): ChartPoint[] {
    const days = 364;
    const gainToday = MARKET / INVESTED - 1;

    return Array.from({ length: days + 1 }, (_, i) => {
      const t = i / days;
      // Um deposito por mes: o investido sobe em degraus ate ao valor de hoje.
      const depositsLeft = Math.floor(((days - i) / days) * 12);
      const invested = INVESTED - depositsLeft * MONTHLY_DEPOSIT;
      // A ondulacao desaparece no fim, para o ultimo ponto bater com o retrato.
      const gain = gainToday * t + (0.03 * Math.sin(t * 9) + 0.008 * Math.sin(t * 47)) * (1 - t);
      const marketValue = cents(invested * (1 + gain));
      return {
        date: isoDay(daysBefore(this.today, days - i)),
        invested: invested.toFixed(2),
        deposited: cents(invested + CASH).toFixed(2),
        marketValue: marketValue.toFixed(2),
        totalValue: cents(marketValue + CASH).toFixed(2),
      };
    });
  }

  dividends(year?: number): { items: DividendItem[]; totalInEuro: string } {
    const todayIso = isoDay(this.today);
    const items: DividendItem[] = [];

    for (const y of [this.today.getFullYear() - 1, this.today.getFullYear()]) {
      for (const p of POSITIONS) {
        for (const month of p.dividend?.months ?? []) {
          const paidOn = `${y}-${String(month).padStart(2, "0")}-15`;
          if (paidOn > todayIso) continue;
          const amount = cents(p.quantity * p.dividend!.perShare);
          items.push({
            externalId: `demo-dividend-${p.ticker}-${paidOn}`,
            paidOn,
            ticker: p.ticker,
            quantity: String(p.quantity),
            amount: amount.toFixed(2),
            currency: p.currency,
            amountInEuro: cents(amount * fx(p, USD_NOW)).toFixed(2),
            type: "ORDINARY",
          });
        }
      }
    }

    const shown = items
      .filter((d) => year === undefined || d.paidOn.startsWith(String(year)))
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || a.ticker.localeCompare(b.ticker));
    const total = shown.reduce((sum, d) => sum + Number(d.amountInEuro), 0);
    return { items: shown, totalInEuro: cents(total).toFixed(2) };
  }

  orders(filter: { ticker?: string; side?: string; limit?: number; offset?: number }): {
    items: OrderItem[];
    total: number;
  } {
    const all: OrderItem[] = [];
    // Cada posicao foi comprada em tres vezes ao longo do ano.
    const SPLIT = [0.5, 0.3, 0.2];

    POSITIONS.forEach((p, i) => {
      SPLIT.forEach((share, k) => {
        const quantity = Math.round(p.quantity * share * 10000) / 10000;
        const price = p.averagePrice * (0.96 + 0.04 * k);
        all.push({
          externalId: `demo-order-${p.ticker}-${k}`,
          filledAt: daysBefore(this.today, 340 - ((i * 37 + k * 97) % 320)).toISOString(),
          ticker: p.ticker,
          side: "BUY",
          orderType: "MARKET",
          quantity: String(quantity),
          price: price.toFixed(2),
          netValue: cents(quantity * price * fx(p, USD_THEN)).toFixed(2),
          fxRate: p.currency === "USD" ? (1 / USD_THEN).toFixed(4) : null,
          initiatedFrom: "WEB",
        });
      });
    });

    // Uma venda, para a coluna do sentido nao ser sempre igual.
    all.push({
      externalId: "demo-order-sell-0",
      filledAt: daysBefore(this.today, 41).toISOString(),
      ticker: "KO_US_EQ",
      side: "SELL",
      orderType: "MARKET",
      quantity: "-3",
      price: "67.10",
      netValue: cents(3 * 67.1 * USD_NOW).toFixed(2),
      fxRate: (1 / USD_NOW).toFixed(4),
      initiatedFrom: "WEB",
    });

    const matching = all
      .filter((o) => !filter.ticker || o.ticker === filter.ticker)
      .filter((o) => !filter.side || o.side === filter.side)
      .sort((a, b) => b.filledAt.localeCompare(a.filledAt));
    return { items: page(matching, filter), total: matching.length };
  }

  cashFlows(filter: { limit?: number; offset?: number }): { items: CashFlowItem[]; total: number } {
    const all: CashFlowItem[] = Array.from({ length: 14 }, (_, i) => ({
      externalId: `demo-cash-${i}`,
      dateTime: new Date(this.today.getFullYear(), this.today.getMonth() - i, 2, 9).toISOString(),
      type: "DEPOSIT",
      amount: MONTHLY_DEPOSIT.toFixed(2),
      currency: "EUR",
      crossesBudget: true,
    }));
    all.push({
      externalId: "demo-cash-withdraw",
      dateTime: new Date(this.today.getFullYear(), this.today.getMonth() - 8, 19, 9).toISOString(),
      type: "WITHDRAW",
      amount: "-250.00",
      currency: "EUR",
      crossesBudget: true,
    });

    const matching = all
      // A data local do dia 2 pode cair depois de hoje no primeiro dia do mes.
      .filter((c) => c.dateTime <= this.today.toISOString())
      .sort((a, b) => b.dateTime.localeCompare(a.dateTime));
    return { items: page(matching, filter), total: matching.length };
  }

  sync(now: Date): SyncReport {
    this.lastSync = now;
    return {
      startedAt: now.toISOString(),
      finishedAt: now.toISOString(),
      stages: STAGES.map((kind) => ({ kind, ok: true, written: 0, skipped: 0, pages: 1 })),
    };
  }
}

function page<T>(rows: T[], { limit, offset }: { limit?: number; offset?: number }): T[] {
  const start = offset ?? 0;
  return rows.slice(start, limit === undefined ? undefined : start + limit);
}
