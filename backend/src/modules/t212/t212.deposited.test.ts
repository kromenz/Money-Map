import { describe, it, expect } from "vitest";
import { depositedSeries } from "./t212.deposited";

const ev = (date: string, type: string, amount: string) => ({ date, type, amount });

describe("depositedSeries", () => {
  it("sem movimentos devolve serie vazia", () => {
    expect(depositedSeries([])).toEqual([]);
  });

  it("acumula os depositos ao longo do tempo", () => {
    const serie = depositedSeries([
      ev("2026-01-05", "DEPOSIT", "100.00"),
      ev("2026-02-05", "DEPOSIT", "250.50"),
    ]);

    expect(serie).toEqual([
      { date: "2026-01-05", deposited: "100.00" },
      { date: "2026-02-05", deposited: "350.50" },
    ]);
  });

  it("um levantamento desce o total, venha negativo ou positivo", () => {
    const negativo = depositedSeries([
      ev("2026-01-05", "DEPOSIT", "500.00"),
      ev("2026-01-09", "WITHDRAW", "-207.60"),
    ]);
    const positivo = depositedSeries([
      ev("2026-01-05", "DEPOSIT", "500.00"),
      ev("2026-01-09", "WITHDRAW", "207.60"),
    ]);

    expect(negativo[1].deposited).toBe("292.40");
    expect(positivo[1].deposited).toBe("292.40");
  });

  it("juros e os outros tipos nao contam como dinheiro depositado", () => {
    const serie = depositedSeries([
      ev("2026-01-05", "DEPOSIT", "100.00"),
      ev("2026-01-06", "INTEREST_ON_FREE_CASH", "0.13"),
      ev("2026-01-07", "TRANSFER", "50.00"),
      ev("2026-01-08", "FEE", "-1.00"),
    ]);

    expect(serie).toEqual([{ date: "2026-01-05", deposited: "100.00" }]);
  });

  it("dois movimentos no mesmo dia dao um so ponto, com o total final", () => {
    const serie = depositedSeries([
      ev("2026-01-05", "DEPOSIT", "100.00"),
      ev("2026-01-05", "DEPOSIT", "40.00"),
    ]);

    expect(serie).toEqual([{ date: "2026-01-05", deposited: "140.00" }]);
  });

  it("ordena por data antes de acumular", () => {
    const serie = depositedSeries([
      ev("2026-03-01", "DEPOSIT", "30.00"),
      ev("2026-01-01", "DEPOSIT", "10.00"),
    ]);

    expect(serie.map((p) => p.deposited)).toEqual(["10.00", "40.00"]);
  });

  it("nao perde centimos numa soma longa", () => {
    const serie = depositedSeries(
      Array.from({ length: 30 }, (_, i) =>
        ev(`2026-01-${String(i + 1).padStart(2, "0")}`, "DEPOSIT", "0.10")
      )
    );

    expect(serie[serie.length - 1].deposited).toBe("3.00");
  });
});
