import { describe, it, expect } from "vitest";
import { CHART_RANGES, dateTicks, formatTick, rangeSeries, rangeStart } from "./chart-range";

const p = (
  date: string,
  invested: number | null,
  marketValue: number | null = null,
  deposited: number | null = null
) => ({
  date,
  invested,
  deposited,
  marketValue,
  // O total da conta mede-se nos mesmos dias que o valor de mercado.
  totalValue: marketValue,
});
const ms = (iso: string) => Date.parse(iso);
const TODAY = "2026-12-16";

describe("rangeStart", () => {
  it("conta para tras a partir de hoje", () => {
    expect(rangeStart("1W", TODAY)).toBe("2026-12-09");
    expect(rangeStart("1M", TODAY)).toBe("2026-11-16");
    expect(rangeStart("3M", TODAY)).toBe("2026-09-16");
    expect(rangeStart("6M", TODAY)).toBe("2026-06-16");
    expect(rangeStart("1Y", TODAY)).toBe("2025-12-16");
  });

  it("desde sempre nao tem inicio", () => {
    expect(rangeStart("All", TODAY)).toBeNull();
  });

  it("um dia que nao existe no mes de destino cai no ultimo desse mes", () => {
    expect(rangeStart("1M", "2026-03-31")).toBe("2026-02-28");
    expect(rangeStart("1Y", "2028-02-29")).toBe("2027-02-28");
  });
});

describe("rangeSeries", () => {
  it("sem pontos nao ha serie", () => {
    expect(rangeSeries([], "All", TODAY)).toEqual([]);
  });

  it("o investido entra no periodo com o valor que ja trazia, e vai ate hoje", () => {
    const out = rangeSeries([p("2026-01-05", 100), p("2026-12-12", 250)], "1W", TODAY);

    expect(out.map((r) => [r.date, r.invested])).toEqual([
      ["2026-12-09", 100],
      ["2026-12-12", 250],
      ["2026-12-16", 250],
    ]);
  });

  it("um periodo sem ordens nenhumas mostra a linha a direito", () => {
    const out = rangeSeries([p("2026-01-05", 100)], "1W", TODAY);
    expect(out.map((r) => [r.date, r.invested])).toEqual([
      ["2026-12-09", 100],
      ["2026-12-16", 100],
    ]);
  });

  it("um periodo maior do que o historico comeca no primeiro ponto", () => {
    const out = rangeSeries([p("2026-11-20", 100)], "1Y", TODAY);
    expect(out[0].date).toBe("2026-11-20");
  });

  it("o valor de mercado nunca se arrasta para as pontas", () => {
    const out = rangeSeries([p("2026-01-05", 100, 90)], "1W", TODAY);
    expect(out.every((r) => r.marketValue === null)).toBe(true);
  });

  it("parte a linha do mercado entre dois dias medidos que nao sao seguidos", () => {
    const out = rangeSeries(
      [p("2026-12-10", 100, 110), p("2026-12-11", 100, 111), p("2026-12-14", 100, 112)],
      "1W",
      TODAY
    );
    expect(out.map((r) => [r.date, r.marketValue])).toEqual([
      ["2026-12-10", 110],
      ["2026-12-11", 111],
      ["2026-12-12", null],
      ["2026-12-14", 112],
      ["2026-12-16", null],
    ]);
  });

  it("cada ponto leva o instante do seu dia, para o eixo ser uma escala de tempo", () => {
    const out = rangeSeries([p("2026-12-16", 100, 110)], "All", TODAY);
    expect(out).toEqual([
      {
        date: TODAY,
        time: ms(TODAY),
        invested: 100,
        deposited: null,
        marketValue: 110,
        totalValue: 110,
      },
    ]);
  });

  it("o depositado arrasta-se como o investido, e o total da conta nunca", () => {
    const out = rangeSeries(
      [p("2026-01-05", 100, 90, 500), p("2026-12-12", 100, null, 800)],
      "1W",
      TODAY
    );

    expect(out.map((r) => [r.date, r.deposited, r.totalValue])).toEqual([
      ["2026-12-09", 500, null],
      ["2026-12-12", 800, null],
      ["2026-12-16", 800, null],
    ]);
  });
});

describe("dateTicks", () => {
  it("num periodo longo marca dias 1, sem repetir meses", () => {
    const ticks = dateTicks(ms("2025-05-13"), ms(TODAY));
    const labels = ticks.map((t) => new Date(t).toISOString().slice(0, 10));

    expect(labels.every((d) => d.endsWith("-01"))).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.length).toBeLessThanOrEqual(8);
    expect(labels.length).toBeGreaterThanOrEqual(4);
  });

  it("numa semana marca um por dia", () => {
    expect(dateTicks(ms("2026-12-09"), ms(TODAY))).toHaveLength(8);
  });

  it("fica sempre dentro do periodo", () => {
    for (const range of CHART_RANGES) {
      const start = ms(rangeStart(range, TODAY) ?? "2025-05-13");
      const ticks = dateTicks(start, ms(TODAY));
      expect(ticks.length).toBeGreaterThan(1);
      expect(ticks.every((t) => t >= start && t <= ms(TODAY))).toBe(true);
    }
  });

  it("um so dia da uma so marca", () => {
    expect(dateTicks(ms(TODAY), ms(TODAY))).toEqual([ms(TODAY)]);
  });
});

describe("formatTick", () => {
  it("mostra o dia em periodos curtos e o mes nos longos", () => {
    expect(formatTick(ms(TODAY), ms("2026-12-09"), ms(TODAY))).toBe("16 Dec");
    expect(formatTick(ms("2026-06-01"), ms("2025-05-13"), ms(TODAY))).toBe("Jun 26");
    // Tres letras como no resto da pagina; o Intl ingles escrevia "Sept".
    expect(formatTick(ms("2026-09-16"), ms("2026-09-16"), ms(TODAY))).toBe("16 Sep");
  });
});
