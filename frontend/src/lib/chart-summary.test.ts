import { describe, it, expect } from "vitest";
import { chartSummary, latestValues } from "./chart-summary";

const row = (
  date: string,
  deposited: number | null,
  totalValue: number | null = null,
  marketValue: number | null = null,
  invested: number | null = null
) => ({ date, invested, deposited, marketValue, totalValue });

describe("chartSummary", () => {
  it("sem pontos nao ha numeros", () => {
    expect(chartSummary([], true)).toEqual({
      accountValue: null,
      deposited: null,
      gain: null,
      gainRate: null,
      since: null,
    });
  });

  it("desde sempre, o ganho e o total da conta menos tudo o que la entrou", () => {
    const out = chartSummary(
      [row("2026-01-05", 1000), row("2026-06-01", 10000, 11000), row("2026-12-16", 10000, 12000)],
      true
    );

    expect(out.accountValue).toBe(12000);
    expect(out.deposited).toBe(10000);
    expect(out.gain).toBe(2000);
    expect(out.gainRate).toBeCloseTo(0.2);
    expect(out.since).toBeNull();
  });

  it("num periodo, um deposito a meio nao conta como ganho", () => {
    // De 10000 para 12500 com 2000 depositados pelo meio: so 500 sao ganho.
    const out = chartSummary(
      [row("2026-12-10", 9000, 10000), row("2026-12-15", 11000, 12300), row("2026-12-16", 11000, 12500)],
      false
    );

    expect(out.gain).toBe(500);
    expect(out.gainRate).toBeCloseTo(500 / 12000);
    expect(out.since).toBe("2026-12-10");
  });

  it("um levantamento a meio nao conta como perda", () => {
    const out = chartSummary(
      [row("2026-12-10", 9000, 10000), row("2026-12-16", 8000, 9100)],
      false
    );

    expect(out.gain).toBe(100);
  });

  it("mede a partir do primeiro dia medido, nao do inicio do periodo", () => {
    const out = chartSummary(
      [row("2026-12-09", 9000), row("2026-12-12", 9000, 10000), row("2026-12-16", 9000, 10400)],
      false
    );

    expect(out.since).toBe("2026-12-12");
    expect(out.gain).toBe(400);
  });

  it("com uma so medicao no periodo ha valor da conta mas nao ha ganho", () => {
    const out = chartSummary([row("2026-12-09", 9000), row("2026-12-16", 9000, 10000)], false);

    expect(out.accountValue).toBe(10000);
    expect(out.gain).toBeNull();
    expect(out.gainRate).toBeNull();
  });

  it("o depositado vem do fim do periodo mesmo sem medicoes", () => {
    const out = chartSummary([row("2026-12-09", 9000), row("2026-12-16", 9500)], false);

    expect(out.deposited).toBe(9500);
    expect(out.accountValue).toBeNull();
  });
});

describe("latestValues", () => {
  it("da o ultimo valor conhecido de cada serie, saltando os vazios", () => {
    const out = latestValues([
      row("2026-12-14", 9000, 10000, 9500, 8000),
      row("2026-12-15", 9500, 10200, 9700, 8100),
      row("2026-12-16", 9500, null, null, 8100),
    ]);

    expect(out).toEqual({ totalValue: 10200, deposited: 9500, marketValue: 9700, invested: 8100 });
  });

  it("uma serie sem valores fica nula", () => {
    expect(latestValues([row("2026-12-16", null)]).deposited).toBeNull();
  });
});
