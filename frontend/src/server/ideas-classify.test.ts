import { describe, expect, it, vi } from "vitest";
import { SECTORS_JSON_SCHEMA } from "@/lib/ideas-output";
import type { HoldingTag } from "@/types/ideas";
import type { Holding } from "@/types/t212";
import { classifySectors, unclassified } from "./ideas-classify";
import { IdeasGenerateError } from "./ideas-generate";
import { buildClassifyPrompt } from "./ideas-runner";

const holding = (ticker: string, name: string, isin: string): Holding =>
  ({
    ticker,
    name,
    isin,
    currency: "USD",
    quantity: "7.5",
    averagePricePaid: "100",
    currentPrice: "123.45",
    currentValue: "925.88",
    totalCost: "750",
    unrealizedPl: "175.88",
    fxImpact: "0",
  }) as Holding;

const holdings = [
  holding("TTWO_US_EQ", "Take-Two Interactive Software", "US8740541094"),
  holding("MSFT_US_EQ", "Microsoft", "US5949181045"),
  holding("IBEe_EQ", "Iberdrola", "ES0144580Y14"),
];
const tag = (ticker: string, sector: HoldingTag["sector"], leaving = false): HoldingTag => ({
  ticker,
  sector,
  sectorAuto: false,
  leaving,
});
const signal = () => new AbortController().signal;

describe("unclassified", () => {
  it("fica com as posicoes sem marca e com as de marca sem setor, de saida ou nao", () => {
    const tags = [tag("TTWO_US_EQ", null, true), tag("MSFT_US_EQ", "Information Technology")];
    expect(unclassified(holdings, tags).map((h) => h.ticker)).toEqual(["TTWO_US_EQ", "IBEe_EQ"]);
  });
});

describe("buildClassifyPrompt", () => {
  it("leva so o nome, o simbolo e o ISIN: nenhum numero da carteira", () => {
    const prompt = buildClassifyPrompt(
      holdings.map((h) => ({ name: h.name, ticker: h.ticker, isin: h.isin }))
    );
    expect(prompt).toContain("- Microsoft (MSFT, ISIN US5949181045)");
    expect(prompt).toContain("Broad ETF");
    for (const secret of ["7.5", "123.45", "925.88", "750", "175.88", "USD"]) {
      expect(prompt).not.toContain(secret);
    }
  });
});

describe("classifySectors", () => {
  it("nao arranca o modelo quando ja esta tudo classificado", async () => {
    const run = vi.fn();
    const tags = holdings.map((h) => tag(h.ticker, "Utilities"));
    await expect(
      classifySectors({ holdings, tags }, signal(), { runClaude: run })
    ).resolves.toEqual({ sectors: [] });
    expect(run).not.toHaveBeenCalled();
  });

  it("pede so as que faltam, com o esquema dos setores, e devolve os tickers da app", async () => {
    const run = vi.fn().mockResolvedValue({
      sectors: [
        { ticker: "IBE", sector: "Utilities" },
        { ticker: "TTWO", sector: "Communication Services" },
      ],
    });
    const sig = signal();
    const result = await classifySectors(
      { holdings, tags: [tag("MSFT_US_EQ", "Information Technology")] },
      sig,
      { runClaude: run }
    );

    expect(result.sectors).toEqual([
      { ticker: "IBEe_EQ", sector: "Utilities" },
      { ticker: "TTWO_US_EQ", sector: "Communication Services" },
    ]);
    const [prompt, passedSignal, , schema] = run.mock.calls[0];
    expect(prompt).toContain("Iberdrola");
    expect(prompt).not.toContain("Microsoft");
    expect(passedSignal).toBe(sig);
    expect(schema).toBe(SECTORS_JSON_SCHEMA);
  });

  it("deita fora um setor inventado e uma posicao que ja tinha setor", async () => {
    const run = vi.fn().mockResolvedValue({
      sectors: [
        { ticker: "IBE", sector: "Video Games" },
        { ticker: "MSFT", sector: "Energy" },
        { ticker: "TTWO", sector: "Communication Services" },
      ],
    });
    const result = await classifySectors(
      { holdings, tags: [tag("MSFT_US_EQ", "Information Technology")] },
      signal(),
      { runClaude: run }
    );
    expect(result.sectors).toEqual([
      { ticker: "TTWO_US_EQ", sector: "Communication Services" },
    ]);
  });

  it("uma resposta que nao e um objeto e invalid-output", async () => {
    const run = vi.fn().mockResolvedValue("nope");
    await expect(
      classifySectors({ holdings, tags: [] }, signal(), { runClaude: run })
    ).rejects.toMatchObject({ code: "invalid-output" });
    await expect(
      classifySectors({ holdings, tags: [] }, signal(), { runClaude: run })
    ).rejects.toBeInstanceOf(IdeasGenerateError);
  });
});
