import { describe, it, expect } from "vitest";
import { mergeChart } from "./t212.chart";

// O total da conta e o valor de mercado mais o dinheiro parado; aqui basta que
// seja outro numero, para se ver que cada um vai para o seu campo.
const snap = (date: string, marketValue: string, totalValue = marketValue) => ({
  date,
  marketValue,
  totalValue,
});

describe("mergeChart", () => {
  it("sem nada devolve serie vazia", () => {
    expect(mergeChart([], [])).toEqual([]);
  });

  it("junta as series pela data", () => {
    const out = mergeChart(
      [{ date: "2026-01-05", invested: "100.00" }],
      [snap("2026-01-05", "105.00", "125.00")],
      [{ date: "2026-01-05", deposited: "120.00" }]
    );

    expect(out).toEqual([
      {
        date: "2026-01-05",
        invested: "100.00",
        deposited: "120.00",
        marketValue: "105.00",
        totalValue: "125.00",
      },
    ]);
  });

  it("o investido mantem-se entre execucoes -- e uma funcao em degrau", () => {
    const out = mergeChart(
      [{ date: "2026-01-05", invested: "100.00" }],
      [snap("2026-01-06", "110.00")]
    );

    expect(out[1]).toMatchObject({ date: "2026-01-06", invested: "100.00", marketValue: "110.00" });
  });

  it("o depositado tambem se arrasta, e um deposito sozinho cria o seu dia", () => {
    const out = mergeChart(
      [{ date: "2026-01-10", invested: "100.00" }],
      [],
      [
        { date: "2026-01-05", deposited: "500.00" },
        { date: "2026-01-20", deposited: "800.00" },
      ]
    );

    expect(out.map((p) => [p.date, p.deposited, p.invested])).toEqual([
      ["2026-01-05", "500.00", null],
      ["2026-01-10", "500.00", "100.00"],
      ["2026-01-20", "800.00", "100.00"],
    ]);
  });

  it("antes da primeira execucao o investido e nulo, nao zero", () => {
    // Zero diria "tinha zero investido". Nulo diz "nao se sabe", que e a
    // verdade antes de haver historico.
    const out = mergeChart(
      [{ date: "2026-02-01", invested: "100.00" }],
      [snap("2026-01-01", "0.00")]
    );

    expect(out[0].invested).toBeNull();
    expect(out[0].deposited).toBeNull();
  });

  it("um dia sem snapshot fica com os valores medidos nulos -- e a lacuna", () => {
    const out = mergeChart(
      [
        { date: "2026-01-05", invested: "100.00" },
        { date: "2026-01-07", invested: "200.00" },
      ],
      [snap("2026-01-05", "105.00")]
    );

    expect(out[1]).toMatchObject({
      date: "2026-01-07",
      invested: "200.00",
      marketValue: null,
      totalValue: null,
    });
  });

  it("devolve as datas por ordem crescente", () => {
    const out = mergeChart(
      [{ date: "2026-03-01", invested: "1.00" }],
      [snap("2026-02-01", "2.00"), snap("2026-01-01", "3.00")]
    );

    expect(out.map((p) => p.date)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
  });
});
