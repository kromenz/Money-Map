import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { columnLetter, locateCells, SheetTargetError } from "./sheet-locate";
import { parseBudgetWorkbook } from "../../../backend/src/modules/budget/budget.parser";
import { buildFixtureWorkbook } from "../../../backend/src/modules/budget/budget.fixture";

const bytes = () =>
  new Uint8Array(
    readFileSync(path.resolve(__dirname, "__fixtures__/budget-2026.xlsx"))
  );

describe("columnLetter", () => {
  it("Janeiro e a coluna C", () => {
    expect(columnLetter(1)).toBe("C");
  });

  it("Dezembro e a coluna N", () => {
    expect(columnLetter(12)).toBe("N");
  });

  it("recusa um mes fora da gama", () => {
    expect(() => columnLetter(0)).toThrow(SheetTargetError);
    expect(() => columnLetter(13)).toThrow(SheetTargetError);
  });
});

describe("locateCells com subtotais de grupo com nome", () => {
  // A folha de 2026 escreve "Total <grupo>" na linha de subtotal. O
  // localizador tem de a tratar como o parser: e o subtotal do grupo, nao uma
  // categoria, senao a verificacao depois de escrever fica sem subtotal para
  // conferir.
  it("encontra o subtotal na linha Total <grupo>", async () => {
    const plain = new Uint8Array(await buildFixtureWorkbook());
    const named = new Uint8Array(await buildFixtureWorkbook({ namedSubtotals: true }));
    const target = {
      section: "expenses" as const,
      group: "Personal and Family",
      name: "Gym",
      month: 1,
    };

    const expected = await locateCells(plain, target);
    const found = await locateCells(named, target);

    expect(expected.groupSubtotal).not.toBeNull();
    expect(found).toEqual(expected);
  });

  it("nao deixa escrever na linha Total <grupo> como se fosse categoria", async () => {
    const named = new Uint8Array(await buildFixtureWorkbook({ namedSubtotals: true }));
    await expect(
      locateCells(named, {
        section: "expenses",
        group: "Personal and Family",
        name: "Total Personal and Family",
        month: 1,
      })
    ).rejects.toThrow(SheetTargetError);
  });
});

describe("locateCells", () => {
  it("resolve todas as categorias da fixture, uma a uma", async () => {
    // Este e o teste que cobre o unico erro que a verificacao do import nao
    // apanha: escrever na categoria errada dentro do mesmo grupo. O parser diz
    // que categorias existem; o localizador tem de as encontrar a todas, e
    // cada uma numa linha diferente.
    const file = bytes();
    const parsed = await parseBudgetWorkbook(Buffer.from(file), 2026);

    const rows = new Set<string>();
    for (const c of parsed.categories) {
      const found = await locateCells(file, { ...c, month: 1 });
      expect(found.cell).toMatch(/^C\d+$/);
      rows.add(found.cell);
    }

    expect(rows.size).toBe(parsed.categories.length);
  });

  it("a celula muda de coluna com o mes e nao de linha", async () => {
    const file = bytes();
    const parsed = await parseBudgetWorkbook(Buffer.from(file), 2026);
    const first = parsed.categories[0];

    const jan = await locateCells(file, { ...first, month: 1 });
    const dez = await locateCells(file, { ...first, month: 12 });

    expect(jan.cell.slice(1)).toBe(dez.cell.slice(1));
    expect(jan.cell[0]).toBe("C");
    expect(dez.cell[0]).toBe("N");
  });

  it("devolve as linhas de subtotal na mesma coluna do mes", async () => {
    const file = bytes();
    const parsed = await parseBudgetWorkbook(Buffer.from(file), 2026);
    // Tem de ser um grupo cujo subtotal o backend tambem reconhece
    // (existe em checksums.groups), senao o teste fica a comparar contra
    // um subtotal que a verificacao do import nunca ve.
    const withGroup = parsed.categories.find(
      (c) => c.group !== "" && `${c.section}/${c.group}` in parsed.checksums.groups
    );
    expect(withGroup).toBeDefined();

    const found = await locateCells(file, { ...withGroup!, month: 5 });

    expect(found.cell[0]).toBe("G");
    expect(found.groupSubtotal?.[0]).toBe("G");
    expect(found.sectionTotal?.[0]).toBe("G");
    // Um subtotal esta sempre abaixo da categoria que o alimenta.
    expect(Number(found.groupSubtotal!.slice(1))).toBeGreaterThan(
      Number(found.cell.slice(1))
    );
  });

  it("devolve groupSubtotal null quando o backend nao reconhece o subtotal do grupo", async () => {
    const file = bytes();
    const parsed = await parseBudgetWorkbook(Buffer.from(file), 2026);
    // Um grupo cujo subtotal e zero em todos os meses nao guarda <v> no XML
    // (o exceljs omite o cache de uma formula com resultado zero), por isso
    // nem o backend nem este localizador veem valor numerico nessa linha.
    // Sem valor numerico, a linha nao e reconhecida como subtotal de grupo
    // e checksums.groups fica sem entrada para ele -- nao ha nada para
    // verificar, por isso o localizador tem de devolver null aqui tambem.
    const withoutGroupChecksum = parsed.categories.find(
      (c) => c.group !== "" && !(`${c.section}/${c.group}` in parsed.checksums.groups)
    );
    expect(withoutGroupChecksum).toBeDefined();

    const found = await locateCells(file, { ...withoutGroupChecksum!, month: 5 });

    expect(found.groupSubtotal).toBeNull();
  });

  it("recusa uma categoria que a folha nao tem", async () => {
    await expect(
      locateCells(bytes(), {
        section: "expenses",
        group: "Home",
        name: "Nao existe",
        month: 3,
      })
    ).rejects.toThrow(SheetTargetError);
  });

  it("recusa a categoria certa na seccao errada", async () => {
    const file = bytes();
    const parsed = await parseBudgetWorkbook(Buffer.from(file), 2026);
    const expense = parsed.categories.find((c) => c.section === "expenses")!;

    await expect(
      locateCells(file, { ...expense, section: "income", month: 3 })
    ).rejects.toThrow(SheetTargetError);
  });
});
