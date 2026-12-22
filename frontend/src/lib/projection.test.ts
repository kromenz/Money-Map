import { describe, it, expect } from "vitest";
import {
  DEFAULT_SETTINGS,
  averageMonthlyDeposit,
  clampMonthly,
  clampRate,
  depositedAt,
  parseSettings,
  project,
} from "./projection";

const RATES = DEFAULT_SETTINGS.rates;
const FLAT = { cautious: 0, base: 0, optimistic: 0 };

const row = (date: string, deposited: number | null) => ({ date, deposited });

describe("project", () => {
  it("o ponto zero e o valor de hoje nas tres curvas", () => {
    const [first] = project(1000, 100, RATES, 5);

    expect(first).toEqual({ year: 0, contributed: 1000, cautious: 1000, base: 1000, optimistic: 1000 });
  });

  it("sem contribuicao, um ano a 5% da 5%", () => {
    const out = project(1000, 0, RATES, 1);

    expect(out).toHaveLength(2);
    expect(out[1].base).toBeCloseTo(1050, 6);
    expect(out[1].cautious).toBeCloseTo(1020, 6);
    expect(out[1].optimistic).toBeCloseTo(1080, 6);
    expect(out[1].contributed).toBe(1000);
  });

  it("com taxa zero, o fim e so o dinheiro posto", () => {
    const last = project(0, 100, FLAT, 5).at(-1)!;

    expect(last).toEqual({ year: 5, contributed: 6000, cautious: 6000, base: 6000, optimistic: 6000 });
  });

  it("dez anos com contribuicao no fim de cada mes", () => {
    const out = project(1000, 100, RATES, 10);
    const last = out.at(-1)!;

    expect(out).toHaveLength(11);
    expect(last.contributed).toBe(13000);
    expect(Math.abs(last.base - 17065.2)).toBeLessThan(1);
    expect(last.cautious).toBeLessThan(last.base);
    expect(last.base).toBeLessThan(last.optimistic);
  });

  it("partir do zero sem contribuir da zero, sem NaN", () => {
    for (const point of project(0, 0, RATES, 5)) {
      expect(point.cautious).toBe(0);
      expect(point.base).toBe(0);
      expect(point.optimistic).toBe(0);
    }
  });
});

describe("depositedAt", () => {
  const rows = [row("2026-08-10", 1000), row("2026-08-20", null), row("2026-09-05", 1500)];

  it("o ultimo valor conhecido ate ao dia, saltando os nulos", () => {
    expect(depositedAt(rows, "2026-08-31")).toBe(1000);
    expect(depositedAt(rows, "2026-09-05")).toBe(1500);
  });

  it("antes do primeiro ponto nao ha valor", () => {
    expect(depositedAt(rows, "2026-08-09")).toBeNull();
    expect(depositedAt([], "2026-08-09")).toBeNull();
  });
});

describe("averageMonthlyDeposit", () => {
  it("seis meses completos de 500 dao 500", () => {
    const rows = [
      row("2026-05-15", 1000),
      row("2026-06-15", 1500),
      row("2026-07-15", 2000),
      row("2026-08-15", 2500),
      row("2026-09-15", 3000),
      row("2026-10-15", 3500),
      row("2026-11-15", 4000),
    ];

    expect(averageMonthlyDeposit(rows, "2026-12-22")).toBe(500);
  });

  it("o deposito do mes corrente nao entra", () => {
    const rows = [row("2026-05-15", 0), row("2026-11-15", 600), row("2026-12-02", 99600)];

    expect(averageMonthlyDeposit(rows, "2026-12-22")).toBe(100);
  });

  it("com dois meses de historico divide por dois, nao por seis", () => {
    const rows = [row("2026-10-03", 1000), row("2026-11-20", 1200)];

    expect(averageMonthlyDeposit(rows, "2026-12-22")).toBe(600);
  });

  it("levantamentos a somar negativo dao zero", () => {
    const rows = [row("2026-05-15", 5000), row("2026-09-15", 1000)];

    expect(averageMonthlyDeposit(rows, "2026-12-22")).toBe(0);
  });

  it("sem serie, ou so com o mes corrente, da zero", () => {
    expect(averageMonthlyDeposit([], "2026-12-22")).toBe(0);
    expect(averageMonthlyDeposit([row("2026-12-02", 800)], "2026-12-22")).toBe(0);
    expect(averageMonthlyDeposit([row("2026-11-02", null)], "2026-12-22")).toBe(0);
  });

  it("em janeiro os seis meses atravessam o ano", () => {
    const rows = [row("2026-06-30", 0), row("2026-12-10", 1200)];

    expect(averageMonthlyDeposit(rows, "2027-01-05")).toBe(200);
  });
});

describe("parseSettings", () => {
  it("nada guardado, ou lixo, da os valores de inicio", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("null")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('"texto"')).toEqual(DEFAULT_SETTINGS);
  });

  it("um horizonte que nao existe volta ao de inicio, e o resto fica", () => {
    expect(parseSettings('{"years":7,"monthly":250}')).toEqual({
      ...DEFAULT_SETTINGS,
      monthly: 250,
    });
  });

  it("valores absurdos ficam dentro dos limites", () => {
    const out = parseSettings(
      JSON.stringify({ years: 20, monthly: -3, rates: { cautious: -1, base: 5, optimistic: "x" } })
    );

    expect(out).toEqual({
      years: 20,
      monthly: 0,
      rates: { cautious: 0, base: 0.3, optimistic: 0.08 },
    });
  });

  it("um objecto valido passa igual", () => {
    const saved = { years: 30, monthly: null, rates: { cautious: 0.01, base: 0.04, optimistic: 0.07 } };

    expect(parseSettings(JSON.stringify(saved))).toEqual(saved);
  });
});

describe("limites", () => {
  it("NaN e negativos dao zero, e o tecto segura o resto", () => {
    expect(clampRate(Number.NaN)).toBe(0);
    expect(clampRate(-0.1)).toBe(0);
    expect(clampRate(10)).toBe(0.3);
    expect(clampRate(0.05)).toBe(0.05);
    expect(clampMonthly(Number.NaN)).toBe(0);
    expect(clampMonthly(-5)).toBe(0);
    expect(clampMonthly(1e12)).toBe(1_000_000);
  });
});
