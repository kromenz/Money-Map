import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { columnLetter, locateCells, SheetTargetError } from "./sheet-locate";
import { parseBudgetWorkbook } from "../../../backend/src/modules/budget/budget.parser";
import { buildFixtureWorkbook } from "../../../backend/src/modules/budget/budget.fixture";
import { buildTransactionsBook, TX_ROWS } from "./__fixtures__/transactions-book";
import { dropRowCache } from "./__fixtures__/uncached-row";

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

describe("locateCells num livro com a tabela Transactions", () => {
  const groceries = (month: number) => ({
    section: "expenses" as const,
    group: "Daily Living",
    name: "Groceries",
    month,
  });

  it("a celula que soma a tabela tem sumsTable e a formula SUMIFS", async () => {
    const found = await locateCells(await buildTransactionsBook(), groceries(1));

    expect(found.cell).toBe(`C${TX_ROWS.Groceries}`);
    expect(found.sumsTable).toBe(true);
    expect(found.formula).toMatch(/^SUMIFS\(Transactions\[Amount\]/);
    expect(found.groupSubtotal).toBe(`C${TX_ROWS["Total Daily Living"]}`);
    expect(found.sectionTotal).toBe(`C${TX_ROWS.expensesTotal}`);
  });

  it("uma celula escrita a mao nao soma a tabela", async () => {
    const file = await buildTransactionsBook({ typedCells: { M41: 450 } });
    const found = await locateCells(file, {
      section: "income",
      group: "",
      name: "Other Income",
      month: 11,
    });

    expect(found.cell).toBe("M41");
    expect(found.formula).toBeNull();
    expect(found.sumsTable).toBe(false);
  });

  it("resolve a formula partilhada pela celula-mestre", async () => {
    // Com o SUMIFS arrastado para o lado no Excel, so a coluna C tem o texto
    // da formula; as outras so dizem de que mestre sao.
    const file = await buildTransactionsBook({ sharedSumifs: true });
    const found = await locateCells(file, groceries(5));

    expect(found.cell).toBe(`G${TX_ROWS.Groceries}`);
    expect(found.sumsTable).toBe(true);
    expect(found.formula).toMatch(/^SUMIFS\(Transactions\[/);
  });

  it("o rotulo do mes vem do cabecalho da grelha", async () => {
    const found = await locateCells(await buildTransactionsBook(), groceries(9));
    expect(found.monthLabel).toBe("SEPT");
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

  it("um subtotal de grupo com cache a zero conta, nos dois lados", async () => {
    // O grupo Home tem o subtotal a zero em todos os meses. O Excel guarda
    // <v>0</v>, mas o cell.value do exceljs larga o result quando e falsy;
    // sem o fallback ao cell.result a linha nao tinha numeros e o subtotal
    // desaparecia (e uma categoria toda a zeros passava a cabecalho).
    const file = bytes();
    const parsed = await parseBudgetWorkbook(Buffer.from(file), 2026);
    expect(parsed.checksums.groups["expenses/Home"]?.months).toEqual(Array(12).fill(0));

    const home = parsed.categories.find((c) => c.section === "expenses" && c.group === "Home");
    expect(home).toBeDefined();
    const found = await locateCells(file, { ...home!, month: 5 });

    expect(found.groupSubtotal).not.toBeNull();
    expect(Number(found.groupSubtotal!.slice(1))).toBeGreaterThan(Number(found.cell.slice(1)));
  });

  it("devolve groupSubtotal null quando o backend nao reconhece o subtotal do grupo", async () => {
    // Sem <v> nenhum (formula nunca calculada) a linha do subtotal nao tem
    // numeros: o backend nao a regista em checksums.groups, e o localizador
    // tem de devolver null tambem -- nao ha nada para verificar.
    const original = bytes();
    const parsedOriginal = await parseBudgetWorkbook(Buffer.from(original), 2026);
    const home = parsedOriginal.categories.find(
      (c) => c.section === "expenses" && c.group === "Home"
    )!;
    const located = await locateCells(original, { ...home, month: 5 });
    const file = dropRowCache(original, Number(located.groupSubtotal!.slice(1)));

    const parsed = await parseBudgetWorkbook(Buffer.from(file), 2026);
    expect("expenses/Home" in parsed.checksums.groups).toBe(false);

    const found = await locateCells(file, { ...home, month: 5 });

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
