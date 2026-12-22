import { describe, it, expect } from "vitest";
import {
  allocation,
  chartData,
  dividendsByMonth,
  formatQuantity,
  plRatio,
  tickerSymbol,
  withWeights,
} from "./t212-metrics";

const holding = (ticker: string, currentValue: string) => ({
  ticker,
  name: ticker,
  isin: "",
  currency: "EUR",
  quantity: "1.00000000",
  averagePricePaid: "10.00000000",
  currentPrice: "12.00000000",
  currentValue,
  totalCost: "10.00",
  unrealizedPl: "2.00",
  fxImpact: "0.00",
});

describe("withWeights", () => {
  it("o peso e a fatia do valor total", () => {
    const rows = withWeights([holding("A", "75.00"), holding("B", "25.00")]);
    expect(rows[0].weight).toBeCloseTo(0.75);
    expect(rows[1].weight).toBeCloseTo(0.25);
  });

  it("uma carteira sem valor nao divide por zero", () => {
    const rows = withWeights([holding("A", "0.00")]);
    expect(rows[0].weight).toBeNull();
  });
});

describe("chartData", () => {
  it("converte para numero e preserva os nulos", () => {
    const out = chartData([
      {
        date: "2026-01-05",
        invested: "100.00",
        deposited: "120.00",
        marketValue: "105.00",
        totalValue: "125.00",
      },
      {
        date: "2026-01-06",
        invested: "100.00",
        deposited: "120.00",
        marketValue: null,
        totalValue: null,
      },
    ]);

    expect(out[0]).toEqual({
      date: "2026-01-05",
      invested: 100,
      deposited: 120,
      marketValue: 105,
      totalValue: 125,
    });
    // Nulo e nao zero: e o que faz o recharts desenhar a lacuna em vez de uma
    // queda a pique ate ao eixo.
    expect(out[1].marketValue).toBeNull();
    expect(out[1].totalValue).toBeNull();
  });

  it("um backend antigo, sem os campos novos, da buracos e nao NaN", () => {
    const antigo = [{ date: "2026-01-05", invested: "100.00", marketValue: "105.00" }];
    const out = chartData(antigo as unknown as Parameters<typeof chartData>[0]);

    expect(out[0].deposited).toBeNull();
    expect(out[0].totalValue).toBeNull();
  });
});

describe("dividendsByMonth", () => {
  const item = (paidOn: string, amountInEuro: string) => ({
    externalId: paidOn,
    paidOn,
    ticker: "A",
    quantity: "1.00000000",
    amount: amountInEuro,
    currency: "EUR",
    amountInEuro,
    type: "ORDINARY",
  });

  it("devolve sempre doze meses, mesmo os vazios", () => {
    expect(dividendsByMonth([], 2026)).toHaveLength(12);
  });

  it("soma os pagamentos do mes", () => {
    const out = dividendsByMonth([item("2026-05-02", "1.50"), item("2026-05-20", "2.50")], 2026);
    expect(out[4].total).toBeCloseTo(4);
  });

  it("ignora pagamentos de outro ano", () => {
    const out = dividendsByMonth([item("2025-05-02", "1.50")], 2026);
    expect(out.every((m) => m.total === 0)).toBe(true);
  });
});

describe("formatQuantity", () => {
  it("accoes completas nao levam casas, fraccoes levam quatro", () => {
    expect(formatQuantity("30.00000000")).toBe("30");
    expect(formatQuantity("2.13274729")).toBe("2.1327");
    expect(formatQuantity("0.02740000")).toBe("0.0274");
  });

  it("a quantidade de uma venda vem negativa e mostra-se sem sinal", () => {
    expect(formatQuantity("-3.00000000")).toBe("3");
    expect(formatQuantity("-0.06840000")).toBe("0.0684");
  });

  it("milhares levam separador", () => {
    expect(formatQuantity("1500.00000000")).toBe("1,500");
  });
});

describe("tickerSymbol", () => {
  it("tira o que a T212 acrescenta ao simbolo", () => {
    expect(tickerSymbol("AAPL_US_EQ")).toBe("AAPL");
    expect(tickerSymbol("ASMLa_EQ")).toBe("ASML");
    expect(tickerSymbol("P911d_EQ")).toBe("P911");
    expect(tickerSymbol("BRK_B_US_EQ")).toBe("BRK.B");
  });

  it("o que nao reconhece fica como esta", () => {
    expect(tickerSymbol("AAPL")).toBe("AAPL");
  });
});

describe("plRatio", () => {
  it("e o ganho sobre o custo", () => {
    expect(plRatio({ ...holding("A", "12.00"), totalCost: "10.00", unrealizedPl: "-2.00" })).toBeCloseTo(-0.2);
  });

  it("sem custo nao ha percentagem", () => {
    expect(plRatio({ ...holding("A", "12.00"), totalCost: "0.00" })).toBeNull();
  });
});

describe("allocation", () => {
  it("mostra os maiores e junta o resto", () => {
    const out = allocation([holding("A", "10"), holding("B", "60"), holding("C", "25"), holding("D", "5")], 2);
    expect(out.map((s) => [s.label, s.weight])).toEqual([
      ["B", 0.6],
      ["C", 0.25],
      ["2 others", 0.15],
    ]);
  });

  it("sem resto nao inventa um", () => {
    expect(allocation([holding("A", "10")], 5).map((s) => s.label)).toEqual(["A"]);
  });

  it("uma carteira sem valor nao tem fatias", () => {
    expect(allocation([holding("A", "0")], 5)).toEqual([]);
  });
});
