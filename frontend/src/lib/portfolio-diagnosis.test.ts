import { describe, it, expect } from "vitest";
import { diagnose } from "./portfolio-diagnosis";
import { GICS, type HoldingTag, type Sector } from "@/types/ideas";
import type { Holding } from "@/types/t212";

const holding = (ticker: string, currentValue: number, currency: string, name = ticker): Holding => ({
  ticker,
  name,
  isin: "",
  currency,
  quantity: "1",
  averagePricePaid: "1",
  currentPrice: "1",
  currentValue: String(currentValue),
  totalCost: "1",
  unrealizedPl: "0",
  fxImpact: "0",
});

const tag = (ticker: string, sector: Sector | null, leaving = false): HoldingTag => ({
  ticker,
  sector,
  sectorAuto: false,
  leaving,
});

const holdings = [
  holding("TTWO", 500, "USD", "Take-Two"),
  holding("AAPL", 300, "USD"),
  holding("VWCE", 150, "EUR"),
  holding("JNJ", 50, "USD"),
];
const tags = [
  tag("TTWO", "Communication Services", true),
  tag("AAPL", "Information Technology"),
  tag("VWCE", "Broad ETF"),
  tag("JNJ", "Health Care"),
];

describe("diagnose", () => {
  it("os pesos sao sobre o que fica, e a saida e medida sobre a carteira de hoje", () => {
    const out = diagnose(holdings, tags);

    expect(out.currencies).toEqual([
      { currency: "USD", weight: 0.7 },
      { currency: "EUR", weight: 0.3 },
    ]);
    expect(out.sectors).toEqual([
      { sector: "Information Technology", weight: 0.6 },
      { sector: "Broad ETF", weight: 0.3 },
      { sector: "Health Care", weight: 0.1 },
    ]);
    expect(out.largest).toEqual({ label: "AAPL", weight: 0.6 });
    expect(out.topThree).toBe(1);
    expect(out.leaving).toEqual([{ ticker: "TTWO", label: "Take-Two", shareOfToday: 0.5 }]);
    expect(out.missingSectors).toEqual(
      GICS.filter((s) => s !== "Information Technology" && s !== "Health Care")
    );
    expect(out.missingSectors).toHaveLength(9);
  });

  it("uma posicao sem marca, ou com o setor por dizer, conta em Unclassified", () => {
    const out = diagnose(
      [holding("A", 100, "EUR"), holding("B", 100, "EUR"), holding("C", 200, "EUR")],
      [tag("B", null), tag("C", "Energy")]
    );

    // Empate a meias: fica primeiro o setor da maior posicao.
    expect(out.sectors).toEqual([
      { sector: "Energy", weight: 0.5 },
      { sector: "Unclassified", weight: 0.5 },
    ]);
  });

  it("a marca de um ticker que ja nao esta na carteira e ignorada", () => {
    const out = diagnose([holding("A", 100, "EUR")], [tag("GONE", "Energy", true)]);

    expect(out.leaving).toEqual([]);
    expect(out.sectors).toEqual([{ sector: "Unclassified", weight: 1 }]);
    expect(out.missingSectors).toContain("Energy");
  });

  it("com tudo de saida nao ha pesos, mas a saida aparece", () => {
    const out = diagnose(holdings, holdings.map((h) => tag(h.ticker, null, true)));

    expect(out).toMatchObject({
      currencies: [],
      sectors: [],
      missingSectors: [],
      largest: null,
      topThree: null,
    });
    expect(out.leaving.map((l) => [l.ticker, l.shareOfToday])).toEqual([
      ["TTWO", 0.5],
      ["AAPL", 0.3],
      ["VWCE", 0.15],
      ["JNJ", 0.05],
    ]);
  });

  it("sem posicoes esta tudo vazio", () => {
    expect(diagnose([], tags)).toEqual({
      currencies: [],
      sectors: [],
      missingSectors: [],
      largest: null,
      topThree: null,
      leaving: [],
    });
  });

  it("GBX conta como GBP", () => {
    const out = diagnose([holding("P", 300, "GBX"), holding("L", 100, "GBP")], []);

    expect(out.currencies).toEqual([{ currency: "GBP", weight: 1 }]);
  });
});
