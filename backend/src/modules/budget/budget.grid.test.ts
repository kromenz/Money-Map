import { describe, it, expect } from "vitest";
import { Prisma } from "@prisma/client";
import { categoriesOfYear, toDisplay, toStored } from "./budget.grid";

describe("categoriesOfYear", () => {
  const all = [{ id: "salario" }, { id: "salary" }, { id: "reforma" }, { id: "dividendos" }];

  it("fica so com as da folha do ano", () => {
    // "Salario" e da folha de 2025 e "Salary" da de 2026: a grelha de 2026 nao
    // pode mostrar as duas.
    const rows = categoriesOfYear(all, new Set(["salary", "reforma"]), new Set(["salary"]));
    expect(rows.map((c) => c.id)).toEqual(["salary", "reforma"]);
  });

  it("mantem uma linha da folha que ainda nao tem valores", () => {
    const rows = categoriesOfYear(all, new Set(["reforma"]), new Set());
    expect(rows.map((c) => c.id)).toEqual(["reforma"]);
  });

  it("nunca esconde uma linha com movimentos no ano, mesmo fora da folha", () => {
    const rows = categoriesOfYear(all, new Set(["salary"]), new Set(["dividendos"]));
    expect(rows.map((c) => c.id)).toEqual(["salary", "dividendos"]);
  });

  it("devolve tudo enquanto o ano nao tiver sido importado", () => {
    expect(categoriesOfYear(all, new Set(), new Set(["salary"]))).toEqual(all);
  });
});

describe("toStored", () => {
  it("inverte poupancas e despesas, e deixa as receitas em paz", () => {
    expect(toStored("savings", 500)).toBe(-500);
    expect(toStored("expenses", 45.9)).toBe(-45.9);
    expect(toStored("income", 1150)).toBe(1150);
  });

  it("aceita Decimal para quem escreve dinheiro sem passar por float", () => {
    expect(toStored("savings", new Prisma.Decimal("500.00")).toFixed(2)).toBe(
      "-500.00"
    );
    expect(toStored("income", new Prisma.Decimal("1.31")).toFixed(2)).toBe(
      "1.31"
    );
  });

  it("toDisplay e a inversa exacta de toStored, seccao a seccao", () => {
    // Esta e a propriedade que a app inteira assume: o que se le e o que se
    // escreveu. Se um dia deixar de ser verdade, os numeros deixam de bater
    // com a folha ao centimo.
    for (const section of ["income", "savings", "expenses"]) {
      for (const value of ["1150.00", "-507.00", "0.00", "0.01"]) {
        const original = new Prisma.Decimal(value);
        expect(toDisplay(section, toStored(section, original)).toFixed(2)).toBe(
          original.toFixed(2)
        );
      }
    }
  });
});

describe("toDisplay", () => {
  it("mostra as receitas tal como estao guardadas", () => {
    expect(toDisplay("income", new Prisma.Decimal("1150")).toFixed(2)).toBe(
      "1150.00"
    );
  });

  it("mantem visiveis os negativos das receitas, como na folha", () => {
    expect(toDisplay("income", new Prisma.Decimal("-507")).toFixed(2)).toBe(
      "-507.00"
    );
  });

  it("volta a inverter o sinal das despesas e das poupancas", () => {
    expect(
      toDisplay("expenses", new Prisma.Decimal("-1728.89")).toFixed(2)
    ).toBe("1728.89");
    expect(toDisplay("savings", new Prisma.Decimal("-200")).toFixed(2)).toBe(
      "200.00"
    );
  });

  it("nao introduz erro de virgula flutuante ao somar centimos", () => {
    const cents = Array.from({ length: 100 }, () => new Prisma.Decimal("0.10"));
    const sum = cents.reduce((a, b) => a.plus(b), new Prisma.Decimal(0));
    expect(sum.toFixed(2)).toBe("10.00");
  });
});
