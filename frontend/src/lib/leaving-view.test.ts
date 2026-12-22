import { describe, it, expect } from "vitest";
import type { HoldingTag } from "@/types/ideas";
import { leavingView } from "./leaving-view";

const tag = (ticker: string, leaving: boolean): HoldingTag => ({
  ticker,
  sector: null,
  sectorAuto: false,
  leaving,
});

describe("leavingView", () => {
  it("sem marcas ainda, espera: nao ha conjunto vazio para contar", () => {
    expect(leavingView(undefined, false)).toEqual({ state: "pending" });
  });

  it("falhadas e sem dados, conta tudo e diz que falhou", () => {
    expect(leavingView(undefined, true)).toEqual({ state: "error", leaving: new Set() });
  });

  it("carregadas, ficam so os tickers de saida", () => {
    expect(leavingView([tag("TTWO", true), tag("AAPL", false)], false)).toEqual({
      state: "ready",
      leaving: new Set(["TTWO"]),
    });
  });

  it("uma releitura falhada nao deita fora as marcas que ja havia", () => {
    expect(leavingView([tag("TTWO", true)], true)).toEqual({
      state: "ready",
      leaving: new Set(["TTWO"]),
    });
  });
});
