import { describe, it, expect } from "vitest";
import {
  bridgeOutcome,
  externalIdFor,
  monthDate,
  parcelsOfCell,
} from "./budget.service";

describe("parcelsOfCell", () => {
  const base = {
    section: "expenses" as const,
    group: "Daily Living",
    name: "Groceries",
    month: 1,
  };

  it("usa as linhas da tabela quando a celula as tem", () => {
    const parcels = [
      { value: 12.5, note: "Pingo Doce" },
      { value: 30, note: null },
    ];
    expect(
      parcelsOfCell({
        ...base,
        sheetValue: 42.5,
        formula: "SUMIFS(Transactions[Amount],Transactions[Category],$B61,Transactions[Month],C$36)",
        tableParcels: parcels,
      })
    ).toEqual(parcels);
  });

  it("sem linhas da tabela, desmonta a formula como antes", () => {
    expect(
      parcelsOfCell({
        ...base,
        sheetValue: 54.27,
        formula: "42.88+11.39",
        tableParcels: null,
      })
    ).toEqual([
      { value: 42.88, note: null },
      { value: 11.39, note: null },
    ]);
  });

  it("um SUMIFS cujas linhas nao batem conta como uma parcela do valor da celula", () => {
    expect(
      parcelsOfCell({
        ...base,
        sheetValue: 999,
        formula: "SUMIFS(Transactions[Amount],Transactions[Category],$B61,Transactions[Month],C$36)",
        tableParcels: null,
      })
    ).toEqual([{ value: 999, note: null }]);
  });
});

describe("monthDate", () => {
  it("data no dia 1 do mes, ao meio-dia UTC", () => {
    const d = monthDate(2026, 7);
    expect(d.toISOString()).toBe("2026-07-01T12:00:00.000Z");
  });

  it("nunca cai no mes anterior por causa de fusos", () => {
    for (let m = 1; m <= 12; m += 1) {
      expect(monthDate(2026, m).getUTCMonth()).toBe(m - 1);
    }
  });
});

describe("externalIdFor", () => {
  it("e determinístico e inclui seccao, grupo e nome", () => {
    const id = externalIdFor(2026, 3, {
      section: "expenses",
      group: "Personal and Family",
      name: "Tecnology",
    });
    expect(id).toBe("excel:2026-03:expenses/Personal and Family/Tecnology");
  });

  it("distingue duas categorias Other de seccoes diferentes", () => {
    const a = externalIdFor(2026, 1, { section: "income", group: "", name: "Other" });
    const b = externalIdFor(2026, 1, { section: "savings", group: "", name: "Other" });
    expect(a).not.toBe(b);
  });

  it("preenche o mes com zero a esquerda para ordenar bem", () => {
    const id = externalIdFor(2026, 1, { section: "income", group: "", name: "X" });
    expect(id).toContain("2026-01:");
  });
});

describe("bridgeOutcome", () => {
  // Foi o import que passou a fazer o corte avancar, portanto e no import que
  // as linhas da ponte desaparecem da grelha. O numero tem de viajar no
  // ImportResult, senao a pessoa importa a folha, ve a grelha encolher, e nao
  // ha mensagem em lado nenhum.
  it("o resultado transporta o numero de transacoes que a ponte removeu", async () => {
    const out = await bridgeOutcome(async () => ({ created: 2, deleted: 31 }));
    expect(out).toEqual({ created: 2, deleted: 31 });
  });

  it("uma reconciliacao falhada nao lanca -- a importacao ja esta confirmada", async () => {
    // Reverter uma importacao verificada ao centimo por causa da ponte seria
    // trocar um problema pequeno por um grande.
    const out = await bridgeOutcome(async () => {
      throw new Error("categoria Trading 212 em falta");
    });

    expect(out.created).toBe(0);
    expect(out.deleted).toBe(0);
    expect(out.error).toContain("categoria Trading 212 em falta");
  });

  it("mas a falha nao fica em silencio: viaja no relatorio", async () => {
    const out = await bridgeOutcome(async () => {
      throw new Error("sem ligacao a base");
    });
    expect(out.error).toBeTruthy();
  });

  it("nada a fazer da zeros sem erro, que e diferente de ter falhado", async () => {
    const out = await bridgeOutcome(async () => ({ created: 0, deleted: 0 }));
    expect(out).toEqual({ created: 0, deleted: 0 });
    expect(out.error).toBeUndefined();
  });
});
