import { describe, it, expect, beforeAll } from "vitest";
import { buildFixtureWorkbook, type FixtureTxRow } from "./budget.fixture";
import {
  parseBudgetWorkbook,
  signedAmount,
  WorkbookFormatError,
} from "./budget.parser";
import type { ParsedWorkbook } from "./budget.parser";

describe("parseBudgetWorkbook", () => {
  let parsed: ParsedWorkbook;

  beforeAll(async () => {
    parsed = await parseBudgetWorkbook(await buildFixtureWorkbook(), 2026);
  });

  it("le o valor cacheado das celulas que sao formulas", () => {
    const tec = parsed.cells.find(
      (c) => c.name === "Tecnology" && c.month === 1
    );
    expect(tec?.sheetValue).toBeCloseTo(109.24, 2);
  });

  it("preserva o reembolso ja netado pela folha", () => {
    const temu = parsed.cells.find((c) => c.name === "Temu" && c.month === 1);
    expect(temu?.sheetValue).toBeCloseTo(12.17, 2);
  });

  it("preserva os negativos dentro da seccao income", () => {
    const irs = parsed.cells.find((c) => c.name === "IRS" && c.month === 1);
    expect(irs?.section).toBe("income");
    expect(irs?.sheetValue).toBeCloseTo(-100, 2);
  });

  it("nao cria celulas para valores a zero nem para meses vazios", () => {
    expect(parsed.cells.some((c) => c.sheetValue === 0)).toBe(false);
    expect(parsed.cells.some((c) => c.name === "Mortgage / Rent")).toBe(false);
  });

  it("cria a categoria mesmo quando ela nao tem dados em mes nenhum", () => {
    expect(
      parsed.categories.some(
        (c) => c.name === "Mortgage / Rent" && c.group === "Home"
      )
    ).toBe(true);
    expect(
      parsed.categories.some(
        (c) => c.name === "Real Vida" && c.section === "income"
      )
    ).toBe(true);
  });

  it("distingue as varias categorias chamadas Other", () => {
    const others = parsed.categories.filter((c) => c.name === "Other");
    expect(others.map((o) => `${o.section}/${o.group}`).sort()).toEqual([
      "expenses/Other",
      "income/",
      "savings/",
    ]);
  });

  it("nao confunde um cabecalho de grupo com uma categoria", () => {
    expect(parsed.categories.some((c) => c.name === "Home")).toBe(false);
    expect(parsed.categories.some((c) => c.name === "Personal and Family")).toBe(
      false
    );
    expect(parsed.categories.some((c) => c.name === "Monthly Totals")).toBe(
      false
    );
  });

  it("extrai os totais mensais que a folha declara", () => {
    expect(parsed.checksums.sections.income.months[0]).toBeCloseTo(1104.7, 2);
    expect(parsed.checksums.sections.income.months[1]).toBeCloseTo(259.21, 2);
    expect(parsed.checksums.sections.savings.months[1]).toBeCloseTo(200, 2);
    expect(
      parsed.checksums.groups["expenses/Personal and Family"].months[0]
    ).toBeCloseTo(129.78, 2);
    expect(
      parsed.checksums.groups["expenses/Other"].months[0]
    ).toBeCloseTo(5, 2);
  });

  it("deixa a null os meses cuja formula nao tem valor em cache", () => {
    // O subtotal do grupo Home e todo a zeros, portanto o Excel nao guarda
    // cache. Nao pode virar 0 -- tem de ficar por comparar.
    const home = parsed.checksums.groups["expenses/Home"];
    expect(home).toBeUndefined();
  });

  it("le uma categoria a zeros como categoria, nao como cabecalho de grupo", () => {
    expect(
      parsed.categories.some(
        (c) => c.name === "Real Vida" && c.section === "income" && c.group === ""
      )
    ).toBe(true);
  });

  it("nao contamina o grupo das categorias seguintes", () => {
    const duo = parsed.categories.find((c) => c.name === "Other" && c.section === "income");
    expect(duo?.group).toBe("");
  });

  it("reconhece um cabecalho de grupo sem o rotulo Annually", () => {
    expect(parsed.categories.some((c) => c.name === "Personal and Family")).toBe(false);
    expect(
      parsed.categories.some(
        (c) => c.name === "Tecnology" && c.group === "Personal and Family"
      )
    ).toBe(true);
  });

  it("distingue o grupo Other das categorias chamadas Other", () => {
    expect(parsed.categories.some((c) => c.name === "Other" && c.group === "Other")).toBe(true);
    expect(
      parsed.categories.some(
        (c) => c.name === "Miscellaneous Expenses" && c.group === "Other"
      )
    ).toBe(true);
  });

  it("ignora a cache obsoleta do total anual", () => {
    // Gym tem cache anual de 999 e meses que somam 8.37. O anual nao e lido.
    const gym = parsed.cells.filter((c) => c.name === "Gym");
    expect(gym).toHaveLength(1);
    expect(gym[0].sheetValue).toBeCloseTo(8.37, 2);
  });

  it("nao le uma linha em branco dentro de um grupo como subtotal", () => {
    expect(
      parsed.checksums.groups["expenses/Personal and Family"].months[0]
    ).toBeCloseTo(129.78, 2);
  });
});

describe("subtotais de grupo com nome", () => {
  // A folha de 2026 passou a escrever "Total Transportation" na linha de
  // subtotal, que antes nao tinha rotulo. Lida como categoria, a linha
  // duplicava a despesa de cada mes e a verificacao recusava o import inteiro.
  let plain: ParsedWorkbook;
  let named: ParsedWorkbook;

  beforeAll(async () => {
    plain = await parseBudgetWorkbook(await buildFixtureWorkbook(), 2026);
    named = await parseBudgetWorkbook(
      await buildFixtureWorkbook({ namedSubtotals: true }),
      2026
    );
  });

  it("nao le a linha Total <grupo> como categoria", () => {
    expect(named.categories.map((c) => c.name)).not.toContain(
      "Total Personal and Family"
    );
    expect(named.categories).toEqual(plain.categories);
  });

  it("nao cria celulas a partir do subtotal", () => {
    expect(named.cells).toEqual(plain.cells);
  });

  it("le-a como o subtotal do grupo, tal como a linha sem rotulo", () => {
    expect(named.checksums.groups).toEqual(plain.checksums.groups);
    expect(
      named.checksums.groups["expenses/Personal and Family"].months[0]
    ).toBeCloseTo(129.78, 2);
  });

  it("uma categoria chamada Total de outra coisa continua a ser categoria", async () => {
    // So o rotulo exacto "Total <grupo em que se esta>" e subtotal. Qualquer
    // outro "Total ..." e uma categoria a que o utilizador deu esse nome.
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      (await buildFixtureWorkbook({ namedSubtotals: true })) as unknown as ArrayBuffer
    );
    const ws = wb.worksheets[0];
    for (let r = 1; r <= ws.rowCount; r += 1) {
      if (ws.getCell(r, 2).value === "Gym") ws.getCell(r, 2).value = "Total Fitness";
    }
    const parsed = await parseBudgetWorkbook(
      Buffer.from(await wb.xlsx.writeBuffer()),
      2026
    );
    expect(parsed.categories.map((c) => c.name)).toContain("Total Fitness");
  });
});

describe("a tabela Transactions", () => {
  // O formato de 2026: as celulas da grelha sao SUMIFS sobre a tabela, e as
  // compras de cada celula sao as linhas da tabela, nao a formula.
  const rows: FixtureTxRow[] = [
    { month: "JAN", category: "Groceries", description: "Pingo Doce", amount: 12.5 },
    { month: "JAN", category: "Groceries", amount: 30 },
    {
      // Month em formula, como no 2027: conta pelo valor em cache.
      month: { formula: 'CHOOSE(1,"JAN")', result: "JAN" },
      category: "Groceries",
      description: "Lidl",
      amount: 7.25,
    },
    {
      // Amount em formula: conta o resultado.
      month: "FEV",
      category: "Groceries",
      description: "Big shop",
      amount: { formula: "409+9", result: 418 },
    },
    // Categoria mal escrita: nenhuma celula a conta.
    { month: "JAN", category: "Grocerys", amount: 5 },
    // Mes que a grelha nao tem.
    { month: "XYZ", category: "Groceries", amount: 3 },
    // Linha toda em branco: ignora-se.
    { month: "", category: "", amount: null },
  ];

  let parsed: ParsedWorkbook;

  beforeAll(async () => {
    parsed = await parseBudgetWorkbook(
      await buildFixtureWorkbook({ transactions: { rows } }),
      2026
    );
  });

  const cellOf = (p: ParsedWorkbook, name: string, month: number) =>
    p.cells.find((c) => c.name === name && c.month === month);

  it("as parcelas de Groceries/JAN vem das linhas, com as notas", () => {
    const cell = cellOf(parsed, "Groceries", 1);
    expect(cell?.sheetValue).toBeCloseTo(49.75, 2);
    expect(cell?.tableParcels).toEqual([
      { value: 12.5, note: "Pingo Doce" },
      { value: 30, note: null },
      { value: 7.25, note: "Lidl" },
    ]);
  });

  it("um Amount em formula conta o resultado", () => {
    expect(cellOf(parsed, "Groceries", 2)?.tableParcels).toEqual([
      { value: 418, note: "Big shop" },
    ]);
  });

  it("uma categoria que a grelha nao tem vai para notCounted", () => {
    expect(parsed.notCounted).toContainEqual({
      row: 7,
      month: "JAN",
      category: "Grocerys",
      amount: 5,
    });
  });

  it("um mes que a grelha nao tem vai para notCounted", () => {
    expect(parsed.notCounted).toContainEqual({
      row: 8,
      month: "XYZ",
      category: "Groceries",
      amount: 3,
    });
  });

  it("a linha em branco nao entra em lado nenhum", () => {
    expect(parsed.notCounted).toHaveLength(2);
    expect(parsed.parcelMismatches).toEqual([]);
  });

  it("uma celula sem SUMIFS continua a ler-se pela formula", () => {
    const tec = cellOf(parsed, "Tecnology", 1);
    expect(tec?.tableParcels).toBeNull();
    expect(tec?.formula).toBe("42.88+11.39+54.97");
  });

  it("uma celula com a cache diferente das linhas entra em parcelMismatches", async () => {
    const stale = await parseBudgetWorkbook(
      await buildFixtureWorkbook({ transactions: { rows, staleCache: { 1: 999 } } }),
      2026
    );
    const cell = cellOf(stale, "Groceries", 1);
    expect(cell?.sheetValue).toBe(999);
    expect(cell?.tableParcels).toBeNull();
    expect(stale.parcelMismatches).toHaveLength(1);
    expect(stale.parcelMismatches[0]).toMatchObject({ name: "Groceries", month: 1 });
    expect(stale.parcelMismatches[0].cell).toMatch(/^C\d+$/);
    // As outras celulas nao sao afectadas.
    expect(cellOf(stale, "Groceries", 2)?.tableParcels).toHaveLength(1);
  });

  it("um SUMIFS partilhado na coluna D e reconhecido", async () => {
    const buffer = await buildFixtureWorkbook({
      transactions: { rows, sharedSumifs: true },
    });

    // O fixture tem mesmo uma formula partilhada no D, senao o teste nao
    // prova nada.
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    let row = 0;
    for (let r = 1; r <= ws.rowCount; r += 1) {
      if (ws.getCell(r, 2).value === "Groceries") row = r;
    }
    expect(ws.getCell(row, 4).value).toMatchObject({ sharedFormula: `C${row}` });

    const shared = await parseBudgetWorkbook(buffer, 2026);
    const feb = cellOf(shared, "Groceries", 2);
    expect(feb?.formula).toContain("SUMIFS(Transactions[");
    expect(feb?.formula).toContain("D$1");
    expect(feb?.tableParcels).toEqual([{ value: 418, note: "Big shop" }]);
    expect(shared.parcelMismatches).toEqual([]);
  });

  it("um livro antigo da tableParcels null em tudo, e notCounted vazio", async () => {
    const old = await parseBudgetWorkbook(await buildFixtureWorkbook(), 2026);
    expect(old.cells.length).toBeGreaterThan(0);
    expect(old.cells.every((c) => c.tableParcels === null)).toBe(true);
    expect(old.notCounted).toEqual([]);
    expect(old.parcelMismatches).toEqual([]);
  });
});

describe("ficheiros que nao sao folhas de orcamento", () => {
  it("um ficheiro que nem sequer e um zip da WorkbookFormatError", async () => {
    // Sem este guard o erro do exceljs escapava e o controller devolvia 500.
    await expect(
      parseBudgetWorkbook(Buffer.from("isto nao e um .xlsx"), 2026)
    ).rejects.toBeInstanceOf(WorkbookFormatError);
  });
});

describe("signedAmount", () => {
  it("mantem o sinal da folha nas receitas", () => {
    expect(signedAmount("income", 1150)).toBe(1150);
    expect(signedAmount("income", -100)).toBe(-100);
  });

  it("inverte o sinal nas despesas e nas poupancas", () => {
    expect(signedAmount("expenses", 109.24)).toBe(-109.24);
    expect(signedAmount("savings", 200)).toBe(-200);
  });
});
