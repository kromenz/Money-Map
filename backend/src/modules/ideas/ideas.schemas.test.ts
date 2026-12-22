import { describe, it, expect } from "vitest";
import {
  autoTagsBodySchema,
  reportBodySchema,
  SECTORS,
  tagBodySchema,
} from "./ideas.schemas";

const fact = {
  text: "Resultados acima do esperado",
  sourceUrl: "https://example.com/noticia",
  sourceTitle: "Exemplo",
};

function idea(overrides: Record<string, unknown> = {}) {
  return {
    kind: "new-etf",
    title: "World ETF",
    instrument: { name: "Vanguard FTSE All-World", ticker: "VWCE", isin: "IE00BK5BQT80" },
    why: "Falta diversificacao",
    facts: [fact],
    analysts: null,
    risks: ["Risco de mercado"],
    suggestedAmount: 100,
    ...overrides,
  };
}

const diagnosis = {
  currencies: [{ currency: "USD", weight: 0.7 }],
  sectors: [{ sector: "Unclassified", weight: 1 }],
  missingSectors: ["Energy"],
  largest: { label: "Apple", weight: 0.6 },
  topThree: 1,
  leaving: [{ ticker: "TTWO", label: "Take-Two", shareOfToday: 0.5 }],
};

function report(overrides: Record<string, unknown> = {}) {
  return {
    amount: 500,
    diagnosis,
    ideas: [idea(), idea({ kind: "add", analysts: fact }), idea({ instrument: null })],
    ...overrides,
  };
}

const accepts = (body: unknown) => reportBodySchema.safeParse(body).success;

describe("SECTORS", () => {
  it("sao os 11 setores GICS mais Broad ETF e Other", () => {
    expect(SECTORS).toEqual([
      "Communication Services", "Consumer Discretionary", "Consumer Staples",
      "Energy", "Financials", "Health Care", "Industrials", "Information Technology",
      "Materials", "Real Estate", "Utilities", "Broad ETF", "Other",
    ]);
  });
});

describe("tagBodySchema", () => {
  it("aceita um setor da lista, null e leaving", () => {
    expect(tagBodySchema.safeParse({ sector: "Energy" }).success).toBe(true);
    expect(tagBodySchema.safeParse({ sector: null, leaving: true }).success).toBe(true);
  });

  it("recusa um setor fora da lista", () => {
    expect(tagBodySchema.safeParse({ sector: "Crypto" }).success).toBe(false);
  });
});

describe("autoTagsBodySchema", () => {
  it("recusa um setor fora da lista ou null", () => {
    const parse = (sector: unknown) =>
      autoTagsBodySchema.safeParse({ sectors: [{ ticker: "AAPL", sector }] }).success;
    expect(parse("Information Technology")).toBe(true);
    expect(parse("Tech")).toBe(false);
    expect(parse(null)).toBe(false);
  });
});

describe("reportBodySchema", () => {
  it("aceita um relatorio valido de tres ideias", () => {
    expect(accepts(report())).toBe(true);
  });

  it("recusa amount <= 0 ou acima de 1000000", () => {
    const one = [idea({ suggestedAmount: 0 })];
    expect(accepts(report({ amount: 0, ideas: one }))).toBe(false);
    expect(accepts(report({ amount: -5, ideas: one }))).toBe(false);
    expect(accepts(report({ amount: 1_000_001, ideas: one }))).toBe(false);
    expect(accepts(report({ amount: 1_000_000, ideas: one }))).toBe(true);
  });

  it("recusa zero ideias e mais de 5", () => {
    expect(accepts(report({ ideas: [] }))).toBe(false);
    const many = (n: number) => Array.from({ length: n }, () => idea({ suggestedAmount: 10 }));
    expect(accepts(report({ ideas: many(5) }))).toBe(true);
    expect(accepts(report({ ideas: many(6) }))).toBe(false);
  });

  it("recusa um sourceUrl que nao comece por http:// ou https://", () => {
    for (const sourceUrl of ["javascript:alert(1)", "ftp://x.com", "example.com"]) {
      expect(accepts(report({ ideas: [idea({ facts: [{ ...fact, sourceUrl }] })] }))).toBe(false);
      expect(accepts(report({ ideas: [idea({ analysts: { ...fact, sourceUrl } })] }))).toBe(false);
    }
    expect(
      accepts(report({ ideas: [idea({ facts: [{ ...fact, sourceUrl: "http://x.com" }] })] }))
    ).toBe(true);
  });

  it("recusa um texto com mais de 2000 caracteres", () => {
    expect(accepts(report({ ideas: [idea({ why: "a".repeat(2000) })] }))).toBe(true);
    const long = "a".repeat(2001);
    expect(accepts(report({ ideas: [idea({ why: long })] }))).toBe(false);
    expect(accepts(report({ ideas: [idea({ risks: [long] })] }))).toBe(false);
    expect(accepts(report({ ideas: [idea({ facts: [{ ...fact, text: long }] })] }))).toBe(false);
  });

  it("recusa mais de 8 factos ou de 6 riscos numa ideia", () => {
    const facts = (n: number) => [idea({ facts: Array.from({ length: n }, () => fact) })];
    expect(accepts(report({ ideas: facts(8) }))).toBe(true);
    expect(accepts(report({ ideas: facts(9) }))).toBe(false);
    const risks = (n: number) => [idea({ risks: Array.from({ length: n }, () => "Um risco") })];
    expect(accepts(report({ ideas: risks(6) }))).toBe(true);
    expect(accepts(report({ ideas: risks(7) }))).toBe(false);
  });

  it("recusa a soma dos suggestedAmount acima de amount", () => {
    const two = (a: number, b: number) => [
      idea({ suggestedAmount: a }),
      idea({ suggestedAmount: b }),
    ];
    expect(accepts(report({ amount: 500, ideas: two(300, 200.01) }))).toBe(false);
    // 0.1 + 0.2 em float passa de 0.3; a conta faz-se em centimos.
    expect(accepts(report({ amount: 0.3, ideas: two(0.1, 0.2) }))).toBe(true);
  });
});
