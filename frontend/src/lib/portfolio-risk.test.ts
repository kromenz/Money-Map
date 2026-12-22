import { describe, it, expect } from "vitest";
import { depositedThisMonth, riskChecks } from "./portfolio-risk";
import type { Holding, Snapshot } from "@/types/t212";

const holding = (name: string, currentValue: number, currency = "EUR"): Holding => ({
  ticker: `${name}_EQ`,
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

const snapshot = (cash: number, totalValue: number): Snapshot => ({
  date: "2026-12-22",
  cash: String(cash),
  invested: "0",
  marketValue: String(totalValue - cash),
  totalValue: String(totalValue),
  realizedPl: "0",
  unrealizedPl: "0",
});

// Dez posicoes de 10%: nada passa linha nenhuma.
const even = Array.from({ length: 10 }, (_, i) => holding(`H${i}`, 100));

const kinds = (holdings: Holding[]) => riskChecks(holdings, null).warnings.map((w) => w.kind);

describe("riskChecks", () => {
  it("uma carteira espalhada nao tem avisos", () => {
    const out = riskChecks(even, snapshot(100, 1100));

    expect(out.warnings).toEqual([]);
    expect(out.largest?.weight).toBeCloseTo(0.1);
    expect(out.topThree).toBeCloseTo(0.3);
    expect(out.currencies).toEqual([{ currency: "EUR", weight: 1 }]);
    expect(out.cashShare).toBeCloseTo(100 / 1100);
  });

  it("uma posicao acima de 20% avisa, com o nome dela", () => {
    // 250 em 1000.
    const out = riskChecks([holding("Big", 250), ...even.slice(0, 5), holding("Rest", 250 - 0)], null);

    expect(out.largest).toEqual({ label: "Big", weight: 0.25 });
    const warning = out.warnings.find((w) => w.kind === "position");
    expect(warning?.message).toBe("Big is 25% of the portfolio, above the 20% line.");
  });

  it("20% exactos nao avisam: a linha e passar, nao tocar", () => {
    const five = Array.from({ length: 5 }, (_, i) => holding(`F${i}`, 200));

    expect(kinds(five)).not.toContain("position");
  });

  it("as tres maiores acima de 50% avisam", () => {
    // 3 x 200 em 1000 = 60%, e nenhuma sozinha passa os 20%.
    const out = riskChecks(
      [holding("A", 200), holding("B", 200), holding("C", 200), ...even.slice(0, 4)],
      null
    );

    expect(out.topThree).toBeCloseTo(0.6);
    expect(out.warnings.map((w) => w.kind)).toEqual(["top-three"]);
    expect(out.warnings[0].message).toBe(
      "The three largest positions are 60% of the portfolio, above the 50% line."
    );
  });

  it("85% numa moeda que nao e o euro avisa; em euros nao", () => {
    const usd = [...even.slice(0, 8).map((h) => ({ ...h, currency: "USD" })), ...even.slice(8)];
    const mostlyUsd = [holding("U", 850, "USD"), holding("E", 150, "EUR")];
    const mostlyEur = [holding("E", 850, "EUR"), holding("U", 150, "USD")];

    expect(kinds(usd)).not.toContain("currency");
    expect(riskChecks(mostlyUsd, null).warnings.find((w) => w.kind === "currency")?.message).toBe(
      "85% of the portfolio is in USD, above the 80% line."
    );
    expect(kinds(mostlyEur)).not.toContain("currency");
  });

  it("GBX e GBP sao a mesma moeda, e a lista vem por peso", () => {
    const out = riskChecks(
      [holding("P", 300, "GBX"), holding("L", 300, "GBP"), holding("E", 400, "EUR")],
      null
    );

    expect(out.currencies).toEqual([
      { currency: "GBP", weight: 0.6 },
      { currency: "EUR", weight: 0.4 },
    ]);
  });

  it("uma moeda por dizer fica Unknown e nao avisa", () => {
    const out = riskChecks([holding("X", 900, ""), holding("E", 100)], null);

    expect(out.currencies[0]).toEqual({ currency: "Unknown", weight: 0.9 });
    expect(out.warnings.map((w) => w.kind)).not.toContain("currency");
  });

  it("sem posicoes, ou com tudo a zero, nao ha pesos nem avisos", () => {
    for (const holdings of [[], [holding("Z", 0), holding("Y", 0)]]) {
      expect(riskChecks(holdings, null)).toEqual({
        largest: null,
        topThree: null,
        currencies: [],
        cashShare: null,
        warnings: [],
        excluded: [],
      });
    }
  });

  it("as posicoes de saida ficam fora dos pesos, mas nao da conta", () => {
    const holdings = [
      { ...holding("Take-Two", 500, "USD"), ticker: "TTWO" },
      holding("AAPL", 300, "USD"),
      holding("VWCE", 150),
      holding("JNJ", 50, "USD"),
    ];
    const account = snapshot(250, 1250);

    const out = riskChecks(holdings, account, new Set(["TTWO"]));

    expect(out.largest).toEqual({ label: "AAPL", weight: 0.6 });
    expect(out.currencies).toEqual([
      { currency: "USD", weight: 0.7 },
      { currency: "EUR", weight: 0.3 },
    ]);
    expect(out.excluded).toEqual(["Take-Two"]);
    expect(out.cashShare).toBe(riskChecks(holdings, account).cashShare);
  });

  it("sem total na conta nao ha parte em caixa", () => {
    expect(riskChecks(even, snapshot(0, 0)).cashShare).toBeNull();
    expect(riskChecks(even, snapshot(250, 1000)).cashShare).toBe(0.25);
  });

  it("uma posicao sem nome usa o simbolo", () => {
    const out = riskChecks([{ ...holding("", 100), ticker: "AAPL_US_EQ" }], null);

    expect(out.largest?.label).toBe("AAPL");
  });
});

describe("depositedThisMonth", () => {
  const row = (date: string, deposited: number | null) => ({ date, deposited });

  it("o que entrou desde o fim do mes anterior", () => {
    const rows = [row("2026-11-10", 1000), row("2026-12-02", 1300), row("2026-12-20", 1500)];

    expect(depositedThisMonth(rows, "2026-12-22")).toBe(500);
  });

  it("sem nada antes do mes, conta tudo", () => {
    expect(depositedThisMonth([row("2026-12-02", 300)], "2026-12-22")).toBe(300);
  });

  it("um mes sem movimentos da zero, e um levantamento da negativo", () => {
    expect(depositedThisMonth([row("2026-11-10", 1000)], "2026-12-22")).toBe(0);
    expect(depositedThisMonth([row("2026-11-10", 1000), row("2026-12-03", 800)], "2026-12-22")).toBe(
      -200
    );
  });

  it("sem serie nao ha numero", () => {
    expect(depositedThisMonth([], "2026-12-22")).toBeNull();
    expect(depositedThisMonth([row("2026-12-02", null)], "2026-12-22")).toBeNull();
  });

  it("em janeiro o mes anterior e dezembro do ano passado", () => {
    const rows = [row("2026-12-30", 1000), row("2027-01-04", 1250)];

    expect(depositedThisMonth(rows, "2027-01-05")).toBe(250);
  });
});
