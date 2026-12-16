import { describe, it, expect } from "vitest";
import { monthStrip } from "./month-strip";

const point = (month: number, income: number, expenses: number, savings: number) => ({
  month,
  income,
  expenses,
  savings,
  unallocated: income - expenses - savings,
});

describe("monthStrip", () => {
  it("escala pela maior sobra do ano", () => {
    const bars = monthStrip([point(0, 1000, 500, 0), point(1, 1000, 750, 0)], 30);
    expect(bars[0]).toEqual({ month: 0, height: 30, negative: false, active: true });
    expect(bars[1].height).toBe(15);
  });

  it("um mes em que se gastou mais do que entrou fica marcado e nao tem altura negativa", () => {
    const bars = monthStrip([point(0, 1000, 600, 0), point(1, 1000, 1200, 0)], 30);
    expect(bars[1]).toEqual({ month: 1, height: 15, negative: true, active: true });
  });

  it("um mes activo com sobra zero ainda se ve", () => {
    const bars = monthStrip([point(0, 1000, 1000, 0), point(1, 1000, 0, 0)], 30);
    expect(bars[0].height).toBe(2);
  });

  it("um mes sem movimento nao tem barra", () => {
    expect(monthStrip([point(0, 0, 0, 0)], 30)[0]).toEqual({
      month: 0,
      height: 0,
      negative: false,
      active: false,
    });
  });

  it("um ano em que todos os meses fecharam a zero nao divide por zero", () => {
    const bars = monthStrip([point(0, 500, 500, 0), point(1, 800, 300, 500)], 30);
    expect(bars.map((b) => b.height)).toEqual([2, 2]);
  });
});
