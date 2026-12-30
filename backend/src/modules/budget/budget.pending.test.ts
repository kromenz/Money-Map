import { describe, it, expect } from "vitest";
import { pendingBodySchema, clearBodySchema } from "./budget.schemas";
import { pendingDateValue, toPendingResponse } from "./budget.pending";
import { Prisma } from "@prisma/client";

describe("pendingBodySchema", () => {
  const valid = {
    year: 2026,
    month: 8,
    section: "expenses",
    group: "Home",
    name: "Groceries",
    amount: "12.50",
  };

  it("aceita um corpo valido", () => {
    expect(pendingBodySchema.safeParse(valid).success).toBe(true);
  });

  it("aceita um grupo vazio -- ha categorias fora de qualquer grupo", () => {
    expect(
      pendingBodySchema.safeParse({ ...valid, group: "" }).success
    ).toBe(true);
  });

  it("recusa um mes fora da gama", () => {
    expect(pendingBodySchema.safeParse({ ...valid, month: 0 }).success).toBe(false);
    expect(pendingBodySchema.safeParse({ ...valid, month: 13 }).success).toBe(false);
  });

  it("recusa uma seccao desconhecida", () => {
    expect(
      pendingBodySchema.safeParse({ ...valid, section: "outra" }).success
    ).toBe(false);
  });

  it("recusa um valor de zero", () => {
    expect(pendingBodySchema.safeParse({ ...valid, amount: "0" }).success).toBe(false);
    expect(pendingBodySchema.safeParse({ ...valid, amount: "-0.00" }).success).toBe(false);
  });

  it("aceita um valor negativo: ha linhas da folha que sao descontos", () => {
    // A Social Security e o IRS vivem em Income com valor negativo.
    expect(pendingBodySchema.safeParse({ ...valid, amount: "-148.23" }).success).toBe(true);
  });

  it("recusa um valor que nao e um numero", () => {
    expect(pendingBodySchema.safeParse({ ...valid, amount: "abc" }).success).toBe(false);
  });

  it("recusa um nome vazio", () => {
    expect(pendingBodySchema.safeParse({ ...valid, name: "" }).success).toBe(false);
  });
});

describe("pendingBodySchema, a data", () => {
  const dec = {
    year: 2026,
    month: 12,
    section: "expenses",
    group: "Home",
    name: "Groceries",
    amount: "12.50",
  };

  it("aceita uma data dentro do ano e mes da entrada", () => {
    const parsed = pendingBodySchema.safeParse({ ...dec, date: "2026-12-12" });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.date).toBe("2026-12-12");
  });

  it("recusa uma data noutro mes -- a linha da tabela cairia noutro mes da grelha", () => {
    expect(pendingBodySchema.safeParse({ ...dec, date: "2026-11-30" }).success).toBe(false);
  });

  it("recusa uma data noutro ano", () => {
    expect(pendingBodySchema.safeParse({ ...dec, date: "2025-12-12" }).success).toBe(false);
  });

  it("recusa uma data que nao existe ou mal escrita", () => {
    for (const date of ["2026-12-32", "2026-12-1", "12/12/2026", ""]) {
      expect(pendingBodySchema.safeParse({ ...dec, date }).success, date).toBe(false);
    }
  });

  it("aceita sem data -- as entradas antigas nao a tinham", () => {
    const parsed = pendingBodySchema.safeParse(dec);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.date).toBeUndefined();
  });
});

describe("pendingDateValue", () => {
  it("a data passa a meia-noite UTC, que o @db.Date guarda sem mudar o dia", () => {
    expect(pendingDateValue("2026-12-12")?.toISOString()).toBe("2026-12-12T00:00:00.000Z");
  });

  it("sem data fica sem data", () => {
    expect(pendingDateValue(undefined)).toBeUndefined();
  });
});

describe("clearBodySchema", () => {
  it("aceita uma lista de ids", () => {
    expect(clearBodySchema.safeParse({ ids: ["a", "b"] }).success).toBe(true);
  });

  it("aceita uma lista vazia -- nada a limpar nao e erro", () => {
    expect(clearBodySchema.safeParse({ ids: [] }).success).toBe(true);
  });

  it("recusa ids que nao sejam strings", () => {
    expect(clearBodySchema.safeParse({ ids: [1] }).success).toBe(false);
  });
});

describe("toPendingResponse", () => {
  it("devolve o valor em string, como o resto do dinheiro na API", () => {
    const row = {
      id: "abc",
      year: 2026,
      month: 8,
      section: "expenses",
      group: "Home",
      name: "Groceries",
      amount: new Prisma.Decimal("12.5"),
      note: "Continente",
      date: new Date("2026-08-12T00:00:00.000Z"),
    };

    expect(toPendingResponse([row])).toEqual([
      {
        id: "abc",
        year: 2026,
        month: 8,
        section: "expenses",
        group: "Home",
        name: "Groceries",
        amount: "12.50",
        // A etiqueta atravessa a fila: sem ela, um gasto registado com o Excel
        // aberto chegava a folha sem nome.
        note: "Continente",
        // So o dia: o frontend escreve-o tal e qual na linha da tabela.
        date: "2026-08-12",
      },
    ]);
  });

  it("uma pendente sem data sai com date null", () => {
    const row = {
      id: "abc",
      year: 2026,
      month: 8,
      section: "expenses",
      group: "Home",
      name: "Groceries",
      amount: new Prisma.Decimal("12.5"),
      note: null,
      date: null,
    };

    expect(toPendingResponse([row])[0].date).toBeNull();
  });
});
