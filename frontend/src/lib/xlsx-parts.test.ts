import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { unzipSync, zipSync } from "fflate";
import ExcelJS from "exceljs";
import { resolveWorkbookParts } from "./xlsx-parts";
import {
  buildTransactionsBook,
  DEFAULT_TX_ROWS,
  TX_ROWS,
  type TxRow,
} from "./__fixtures__/transactions-book";
import { parseBudgetWorkbook } from "../../../backend/src/modules/budget/budget.parser";

const legacyBytes = () =>
  new Uint8Array(readFileSync(path.resolve(__dirname, "__fixtures__/budget-2026.xlsx")));

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const encode = (s: string) => new TextEncoder().encode(s);

async function load(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  return wb;
}

function amountOf(row: TxRow): number {
  return typeof row.amount === "number" ? row.amount : row.amount.result;
}

describe("resolveWorkbookParts", () => {
  it("acha a grelha e a tabela pelo nome", async () => {
    const parts = resolveWorkbookParts(unzipSync(await buildTransactionsBook()));

    expect(parts.grid.name).toBe("Personal Budget");
    expect(parts.sheets.map((s) => s.name)).toEqual([
      "Personal Budget",
      "Transactions",
      "Chart Data",
    ]);
    expect(parts.transactions).not.toBeNull();
    expect(parts.transactions.sheet.name).toBe("Transactions");
    expect(parts.transactions.tablePath.startsWith("xl/tables/")).toBe(true);
  });

  it("os caminhos devolvidos existem no zip", async () => {
    const files = unzipSync(await buildTransactionsBook());
    const parts = resolveWorkbookParts(files);

    for (const sheet of parts.sheets) expect(files[sheet.path]).toBeDefined();
    expect(files[parts.transactions.tablePath]).toBeDefined();
    expect(decode(files[parts.transactions.tablePath])).toContain('name="Transactions"');
  });

  it("um livro de um so separador nao tem tabela", () => {
    const parts = resolveWorkbookParts(unzipSync(legacyBytes()));

    expect(parts.grid.name).toBe("Personal Budget");
    expect(parts.grid.path).toBe("xl/worksheets/sheet1.xml");
    expect(parts.transactions).toBeNull();
  });

  it("acha a tabela pelo displayName quando o name e outro", async () => {
    const files = unzipSync(await buildTransactionsBook());
    const tablePath = resolveWorkbookParts(files).transactions.tablePath;
    files[tablePath] = encode(
      decode(files[tablePath]).replace(/(<table\b[^>]*?)\bname="Transactions"/, '$1name="Tabela1"')
    );

    const parts = resolveWorkbookParts(files);
    expect(parts.transactions).not.toBeNull();
    expect(parts.transactions.tablePath).toBe(tablePath);
  });

  it("uma tabela com outro nome nao conta", async () => {
    const files = unzipSync(await buildTransactionsBook());
    const tablePath = resolveWorkbookParts(files).transactions.tablePath;
    files[tablePath] = encode(decode(files[tablePath]).replace(/"Transactions"/g, '"Outra"'));

    expect(resolveWorkbookParts(files).transactions).toBeNull();
  });

  it("a grelha e o primeiro separador do workbook.xml, nao o sheet1.xml", async () => {
    const files = unzipSync(await buildTransactionsBook());
    const wb = decode(files["xl/workbook.xml"]);
    const sheetTags = wb.match(/<sheet\b[^>]*\/>/g);
    // Troca a ordem: o Transactions passa a ser o primeiro separador.
    const swapped = wb
      .replace(sheetTags[0], "@@PRIMEIRO@@")
      .replace(sheetTags[1], sheetTags[0])
      .replace("@@PRIMEIRO@@", sheetTags[1]);
    files["xl/workbook.xml"] = encode(swapped);

    const parts = resolveWorkbookParts(files);
    expect(parts.grid.name).toBe("Transactions");
    expect(parts.transactions.sheet.path).toBe(parts.grid.path);
  });

  it("recusa um zip sem workbook.xml", () => {
    expect(() => resolveWorkbookParts({})).toThrow();
  });
});

describe("buildTransactionsBook", () => {
  it("o ExcelJS le os tres separadores", async () => {
    const wb = await load(await buildTransactionsBook());
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      "Personal Budget",
      "Transactions",
      "Chart Data",
    ]);
  });

  it("a celula de Groceries/JAN e um SUMIFS com a soma das linhas na cache", async () => {
    const wb = await load(await buildTransactionsBook());
    const ws = wb.getWorksheet("Personal Budget");
    const row = TX_ROWS.Groceries;
    expect(ws.getCell(row, 2).value).toBe("Groceries");

    const cell = ws.getCell(`C${row}`).value as { formula: string; result: number };
    expect(cell.formula).toBe(
      `SUMIFS(Transactions[Amount],Transactions[Category],$B${row},Transactions[Month],C$36)`
    );

    const expected = DEFAULT_TX_ROWS.filter(
      (r) => r.month === "JAN" && r.category === "Groceries"
    ).reduce((acc, r) => acc + amountOf(r), 0);
    expect(expected).toBeGreaterThan(0);
    expect(cell.result).toBeCloseTo(expected, 9);
  });

  it("o cabecalho dos meses esta na linha 36, com SEPT", async () => {
    const ws = (await load(await buildTransactionsBook())).getWorksheet("Personal Budget");
    const labels = [];
    for (let c = 3; c <= 14; c += 1) labels.push(ws.getCell(36, c).value);
    expect(labels).toEqual([
      "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
      "JUL", "AUG", "SEPT", "OCT", "NOV", "DEC",
    ]);
  });

  it("o parser do import le a grelha com as categorias e os totais", async () => {
    const parsed = await parseBudgetWorkbook(Buffer.from(await buildTransactionsBook()), 2026);

    expect(parsed.categories.map((c) => `${c.section}/${c.group}/${c.name}`)).toEqual([
      "income//Salary",
      "income//Other Income",
      "income//Dividends",
      "income//Interest",
      "savings//Savings and Investments",
      "expenses/Daily Living/Groceries",
      "expenses/Daily Living/Clothing and Shoes",
    ]);
    // Janeiro: 59.8 em Groceries, nada em Clothing.
    expect(parsed.checksums.groups["expenses/Daily Living"].months[0]).toBeCloseTo(59.8, 9);
    expect(parsed.checksums.sections.expenses.months[0]).toBeCloseTo(59.8, 9);
    expect(parsed.checksums.sections.income.months[0]).toBeCloseTo(1500, 9);
  });

  it("um SUMIFS que da zero guarda <v>0</v>, nao uma cache vazia", async () => {
    const files = unzipSync(await buildTransactionsBook());
    const grid = decode(files[resolveWorkbookParts(files).grid.path]);
    // Abril nao tem movimentos.
    expect(grid).toMatch(new RegExp(`<c r="F${TX_ROWS.Groceries}"[^>]*><f>SUMIFS\\([^<]*</f><v>0</v></c>`));
    expect(grid).toMatch(new RegExp(`<c r="F${TX_ROWS.expensesTotal}"[^>]*><f>[^<]*</f><v>0</v></c>`));
  });

  it("uma celula de typedCells fica com o valor a mao e entra nos totais", async () => {
    const wb = await load(await buildTransactionsBook({ typedCells: { M41: 450 } }));
    const ws = wb.getWorksheet("Personal Budget");

    expect(ws.getCell("B41").value).toBe("Other Income");
    expect(ws.getCell("M41").value).toBe(450);
    // A linha de NOV/Other Income que o fixture traz deixa de contar.
    const total = ws.getCell(`M${TX_ROWS.incomeTotal}`).value as { result: number };
    const novIncome = DEFAULT_TX_ROWS.filter(
      (r) => r.month === "NOV" && ["Salary", "Dividends", "Interest"].includes(r.category)
    ).reduce((acc, r) => acc + amountOf(r), 0);
    expect(total.result).toBeCloseTo(450 + novIncome, 9);
  });

  it("recusa typedCells fora das celulas de categoria", async () => {
    await expect(buildTransactionsBook({ typedCells: { B41: 1 } })).rejects.toThrow();
    await expect(buildTransactionsBook({ typedCells: { C45: 1 } })).rejects.toThrow();
  });

  it("com sharedSumifs os SUMIFS de cada linha sao formula partilhada a partir de C", async () => {
    const bytes = await buildTransactionsBook({ sharedSumifs: true });
    const files = unzipSync(bytes);
    const grid = decode(files[resolveWorkbookParts(files).grid.path]);
    const row = TX_ROWS.Groceries;

    expect(grid).toMatch(
      new RegExp(`<c r="C${row}"[^>]*><f t="shared" ref="C${row}:N${row}" si="\\d+">SUMIFS\\(`)
    );
    expect(grid).toMatch(new RegExp(`<c r="D${row}"[^>]*><f t="shared" si="\\d+"/>`));

    const ws = (await load(bytes)).getWorksheet("Personal Budget");
    expect(ws.getCell(`D${row}`).formula).toBe(
      `SUMIFS(Transactions[Amount],Transactions[Category],$B${row},Transactions[Month],D$36)`
    );
  });

  it("com sharedSumifs e a celula C a mao, o mestre passa para a D", async () => {
    const bytes = await buildTransactionsBook({
      sharedSumifs: true,
      typedCells: { C41: 5, M41: 450 },
    });
    const ws = (await load(bytes)).getWorksheet("Personal Budget");

    expect(ws.getCell("C41").value).toBe(5);
    expect(ws.getCell("M41").value).toBe(450);
    expect(ws.getCell("D41").formula).toBe(
      "SUMIFS(Transactions[Amount],Transactions[Category],$B41,Transactions[Month],D$36)"
    );
    expect(ws.getCell("N41").formula).toBe(
      "SUMIFS(Transactions[Amount],Transactions[Category],$B41,Transactions[Month],N$36)"
    );
  });

  it("a tabela vai de B2 ate a ultima linha, com as linhas vazias pedidas no fim", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 3);
    const files = unzipSync(await buildTransactionsBook({ rows, trailingEmptyRows: 2 }));
    const table = decode(files[resolveWorkbookParts(files).transactions.tablePath]);

    const end = 2 + rows.length + 2;
    expect(table).toContain(`ref="B2:F${end}"`);
    expect(table).toContain(`<autoFilter ref="B2:F${end}"/>`);
    expect(table).toContain('totalsRowShown="0"');
    expect(table).toMatch(
      /<tableColumn id="1" name="Date"\/>[\s\S]*name="Month"[\s\S]*name="Category"[\s\S]*name="Description"[\s\S]*name="Amount"/
    );
  });

  it("as linhas da tabela tem a data como numero com estilo de data", async () => {
    const bytes = await buildTransactionsBook();
    const files = unzipSync(bytes);
    const sheet = decode(files[resolveWorkbookParts(files).transactions.sheet.path]);
    const first = DEFAULT_TX_ROWS[0];

    expect(first.date).toBe("2026-01-03");
    expect(sheet).toMatch(/<c r="B3" s="\d+"><v>46025<\/v><\/c>/);

    const ws = (await load(bytes)).getWorksheet("Transactions");
    // O ExcelJS le um numero com formato de data como Date.
    expect(ws.getCell("B3").value).toEqual(new Date(Date.UTC(2026, 0, 3)));
    expect(ws.getCell("B3").numFmt).toBe("yyyy-mm-dd");
    // As linhas sem data tambem tem o estilo, para a escrita o copiar.
    expect(sheet).toMatch(/<c r="B5" s="\d+"\/>/);
    expect(ws.getCell("C3").value).toBe(first.month);
    expect(ws.getCell("D3").value).toBe(first.category);
    expect(ws.getCell("F3").value).toBe(first.amount);
  });

  it("um Amount em formula guarda a formula e o resultado", async () => {
    const rows: TxRow[] = [
      { month: "MAR", category: "Other Income", amount: { formula: "409+9", result: 418 } },
    ];
    const ws = (await load(await buildTransactionsBook({ rows }))).getWorksheet("Transactions");
    expect(ws.getCell("F3").value).toEqual({ formula: "409+9", result: 418 });
  });

  it("D1 tem o link para a proxima linha vazia com a ultima linha da tabela", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 4);
    const ws = (await load(await buildTransactionsBook({ rows }))).getWorksheet("Transactions");
    const d1 = ws.getCell("D1").value as { formula: string };
    expect(d1.formula).toBe(
      `HYPERLINK("#'Transactions'!B"&(COUNTA($D$3:$D$${2 + rows.length})+3),"➕ Go to next empty row")`
    );
  });

  it("com monthFormula a coluna Month e calculada", async () => {
    const files = unzipSync(await buildTransactionsBook({ monthFormula: true }));
    const parts = resolveWorkbookParts(files);
    const table = decode(files[parts.transactions.tablePath]);

    expect(table).toMatch(
      /<tableColumn id="2" name="Month"><calculatedColumnFormula>IF\(.*CHOOSE\(MONTH\(.*"SEPT".*"DEC"\)\)<\/calculatedColumnFormula><\/tableColumn>/
    );

    const ws = (await load(zipSync(files))).getWorksheet("Transactions");
    const c3 = ws.getCell("C3").value as { formula: string; result: string };
    expect(c3.formula).toContain("CHOOSE(MONTH(");
    expect(c3.result).toBe(DEFAULT_TX_ROWS[0].month);
  });

  it("sem monthFormula a coluna Month nao tem formula", async () => {
    const files = unzipSync(await buildTransactionsBook());
    const table = decode(files[resolveWorkbookParts(files).transactions.tablePath]);
    expect(table).not.toContain("calculatedColumnFormula");
  });

  it("Monthly remaining: traco ate marco, abril a mao, e o padrao dali em diante", async () => {
    const ws = (await load(await buildTransactionsBook())).getWorksheet("Personal Budget");
    const r = TX_ROWS.remaining;

    expect(ws.getCell(r, 2).value).toBe("Monthly remaining");
    expect(ws.getCell(`C${r}`).value).toBe("-");
    expect(ws.getCell(`E${r}`).value).toBe("-");
    expect(ws.getCell(`F${r}`).value).toEqual({ formula: "100+20", result: 120 });

    const g = ws.getCell(`G${r}`).value as { formula: string; result: number };
    const { incomeTotal: inc, savingsTotal: sav, expensesTotal: exp, Dividends: div, Interest: int } =
      TX_ROWS;
    expect(g.formula).toBe(`G${inc}-G${sav}-G${exp}+F${r}-(G${div}+G${int})`);
    expect(g.result).toBeCloseTo(120, 9); // maio sem movimentos

    const n = ws.getCell(`N${r}`).value as { formula: string; result: number };
    expect(n.formula).toBe(`N${inc}-N${sav}-N${exp}+M${r}-(N${div}+N${int})`);
    expect(typeof n.result).toBe("number");
  });

  it("o Chart Data tem formulas que apontam para o Personal Budget", async () => {
    const ws = (await load(await buildTransactionsBook())).getWorksheet("Chart Data");
    const formulas: string[] = [];
    ws.eachRow((row) =>
      row.eachCell((cell) => {
        if (cell.formula) formulas.push(cell.formula);
      })
    );
    expect(formulas.some((f) => f.includes("'Personal Budget'!"))).toBe(true);
  });
});
