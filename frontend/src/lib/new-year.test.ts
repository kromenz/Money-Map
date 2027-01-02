import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { unzipSync, zipSync } from "fflate";
import ExcelJS from "exceljs";
import {
  buildNextYearWorkbook,
  NotTransactionsFormatError,
  showCreateNextYear,
} from "./new-year";
import { readTableInfo } from "./table-write";
import { resolveWorkbookParts } from "./xlsx-parts";
import { applyExpenses } from "./xlsx-package";
import { parseBudgetWorkbook } from "../../../backend/src/modules/budget/budget.parser";
import {
  buildTransactionsBook,
  monthColumnFormula,
  TX_ROWS,
  type TransactionsBookOptions,
} from "./__fixtures__/transactions-book";

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const encode = (s: string) => new TextEncoder().encode(s);

async function load(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  return wb;
}

/** O XML de uma celula, ou null. */
function cellXml(sheetXml: string, ref: string): string | null {
  const m = new RegExp(`<c\\b[^>]*?\\br="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(sheetXml);
  return m ? m[0] : null;
}

/** A formula de uma celula (sem descodificar), ou null. */
function formulaOf(sheetXml: string, ref: string): string | null {
  const c = cellXml(sheetXml, ref);
  const m = c ? /<f\b[^>]*>([^<]*)<\/f>/.exec(c) : null;
  return m ? m[1] : null;
}

function cacheOf(sheetXml: string, ref: string): string | null {
  const c = cellXml(sheetXml, ref);
  const m = c ? /<v>([^<]*)<\/v>/.exec(c) : null;
  return m ? m[1] : null;
}

const MONTH_COLS = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];
const CATEGORY_ROWS = [
  TX_ROWS.Salary,
  TX_ROWS["Other Income"],
  TX_ROWS.Dividends,
  TX_ROWS.Interest,
  TX_ROWS["Savings and Investments"],
  TX_ROWS.Groceries,
  TX_ROWS["Clothing and Shoes"],
];

const sumifs = (col: string, row: number) =>
  `SUMIFS(Transactions[Amount],Transactions[Category],$B${row},Transactions[Month],${col}$${TX_ROWS.header})`;

type Result = {
  source: Uint8Array;
  sourceFiles: Record<string, Uint8Array>;
  bytes: Uint8Array;
  januaryCarry: number;
  files: Record<string, Uint8Array>;
  gridPath: string;
  txPath: string;
  tablePath: string;
  grid: string;
  tx: string;
  table: string;
};

async function build(opts: TransactionsBookOptions = {}): Promise<Result> {
  const source = await buildTransactionsBook(opts);
  const sourceFiles = unzipSync(source);
  const { bytes, januaryCarry } = buildNextYearWorkbook(source);
  const files = unzipSync(bytes);
  const parts = resolveWorkbookParts(files);
  return {
    source,
    sourceFiles,
    bytes,
    januaryCarry,
    files,
    gridPath: parts.grid.path,
    txPath: parts.transactions.sheet.path,
    tablePath: parts.transactions.tablePath,
    grid: decode(files[parts.grid.path]),
    tx: decode(files[parts.transactions.sheet.path]),
    table: decode(files[parts.transactions.tablePath]),
  };
}

describe("buildNextYearWorkbook", () => {
  let r: Result;
  beforeAll(async () => {
    r = await build({ typedCells: { M41: 450 }, sharedSumifs: true });
  });

  it("leaves the table with one empty data row and a calculated Month", () => {
    const info = readTableInfo(r.table);
    expect(info.ref).toBe("B2:F3");
    expect(/<autoFilter\b[^>]*\bref="B2:F3"/.test(r.table)).toBe(true);
    const month = info.columns.find((c) => c.name === "Month");
    expect(month.calculatedFormula).toBe(monthColumnFormula());
  });

  it("the empty row carries the Month formula", () => {
    expect(formulaOf(r.tx, "C3")).not.toBeNull();
    expect(formulaOf(r.tx, "C3")).toContain("CHOOSE(MONTH(");
  });

  it("no data row keeps a Category, an Amount or a Date, but the styles stay", async () => {
    const ws = (await load(r.bytes)).getWorksheet("Transactions");
    for (let row = 3; row <= 13; row += 1) {
      expect(ws.getCell(`B${row}`).value ?? null).toBeNull();
      expect(ws.getCell(`D${row}`).value ?? null).toBeNull();
      expect(ws.getCell(`F${row}`).value ?? null).toBeNull();
    }
    // A <row> e o s ficam, para escrever la a mao com o mesmo aspecto.
    expect(cellXml(r.tx, "B5")).toMatch(/\bs="\d+"/);
    expect(cellXml(r.tx, "F9")).toMatch(/\bs="\d+"/);
    expect(cellXml(r.tx, "F9")).not.toMatch(/<f>/);
  });

  it("every category cell sums the table, with a zero cache", () => {
    for (const row of CATEGORY_ROWS) {
      for (const col of MONTH_COLS) {
        const ref = `${col}${row}`;
        expect(formulaOf(r.grid, ref), ref).toBe(sumifs(col, row));
        expect(cacheOf(r.grid, ref), ref).toBe("0");
      }
    }
  });

  it("the typed cell becomes a SUMIFS and the shared ones explicit", () => {
    expect(formulaOf(r.grid, "M41")).toBe(sumifs("M", 41));
    expect(cacheOf(r.grid, "M41")).toBe("0");
    expect(r.grid).not.toMatch(/t="shared"/);
    expect(formulaOf(r.grid, "D40")).toBe(sumifs("D", 40));
  });

  it("subtotals and totals keep their formulas with a zero cache", () => {
    expect(formulaOf(r.grid, `C${TX_ROWS.incomeTotal}`)).toBe("SUM(C40:C43)");
    expect(cacheOf(r.grid, `M${TX_ROWS.incomeTotal}`)).toBe("0");
    expect(formulaOf(r.grid, `K${TX_ROWS["Total Daily Living"]}`)).toBe("SUM(K54:K55)");
    expect(cacheOf(r.grid, `K${TX_ROWS["Total Daily Living"]}`)).toBe("0");
    expect(cacheOf(r.grid, `O${TX_ROWS.incomeTotal}`)).toBe("0");
    expect(cacheOf(r.grid, `O${TX_ROWS.Salary}`)).toBe("0");
  });

  it("the next-empty-row link counts the Category column of the table", () => {
    const f = formulaOf(r.tx, "D1");
    expect(f).toContain("COUNTA(Transactions[Category])");
    expect(f).not.toContain("$D$3");
  });

  it("adds a Not counted check below Potential to Save", async () => {
    const ws = (await load(r.bytes)).getWorksheet("Personal Budget");
    expect(ws.getCell("F9").value).toBe("Not counted");
    expect(formulaOf(r.grid, "H9")).toBe(
      `SUM(Transactions[Amount])-(O${TX_ROWS.incomeTotal}+O${TX_ROWS.savingsTotal}+O${TX_ROWS.expensesTotal})`
    );
    expect(cacheOf(r.grid, "H9")).toBe("0");
    // As mesmas fusoes do bloco.
    expect(r.grid).toContain('<mergeCell ref="F9:G9"/>');
    expect(r.grid).toContain('<mergeCell ref="H9:I9"/>');
    const count = /<mergeCells\b[^>]*\bcount="(\d+)"/.exec(r.grid);
    expect(Number(count[1])).toBe((r.grid.match(/<mergeCell\b/g) ?? []).length);
  });

  it("January starts from December's remaining of the source", async () => {
    const src = (await load(r.source)).getWorksheet("Personal Budget");
    const n = src.getCell(`N${TX_ROWS.remaining}`).value as { result: number };
    expect(r.januaryCarry).toBe(Math.round(n.result * 100) / 100);
    const rem = TX_ROWS.remaining;
    expect(formulaOf(r.grid, `C${rem}`)).toBe(
      `C${TX_ROWS.incomeTotal}-C${TX_ROWS.savingsTotal}-C${TX_ROWS.expensesTotal}` +
        `+${r.januaryCarry}-(C${TX_ROWS.Dividends}+C${TX_ROWS.Interest})`
    );
    expect(cacheOf(r.grid, `C${rem}`)).toBe("0");
  });

  it("the other months repeat the last month's pattern, shifted", () => {
    const rem = TX_ROWS.remaining;
    const pattern = (c: string, prev: string) =>
      `${c}${TX_ROWS.incomeTotal}-${c}${TX_ROWS.savingsTotal}-${c}${TX_ROWS.expensesTotal}` +
      `+${prev}${rem}-(${c}${TX_ROWS.Dividends}+${c}${TX_ROWS.Interest})`;
    expect(formulaOf(r.grid, `D${rem}`)).toBe(pattern("D", "C"));
    // Abril estava a mao na origem e nao passa.
    expect(formulaOf(r.grid, `F${rem}`)).toBe(pattern("F", "E"));
    expect(formulaOf(r.grid, `N${rem}`)).toBe(pattern("N", "M"));
    for (const col of MONTH_COLS) expect(cacheOf(r.grid, `${col}${rem}`)).toBe("0");
    expect(cellXml(r.grid, `D${rem}`)).not.toMatch(/\bt="/);
  });

  it("leaves Dividends and Interest out when the source has no such term", async () => {
    const source = await buildTransactionsBook();
    const files = unzipSync(source);
    const gridPath = resolveWorkbookParts(files).grid.path;
    const rem = TX_ROWS.remaining;
    files[gridPath] = encode(
      decode(files[gridPath]).replace(/(<c r="N60"[^>]*><f>)[^<]*(<\/f>)/, (_, a, b) => `${a}N45-N50-N57+M60${b}`)
    );
    const out = unzipSync(buildNextYearWorkbook(zipSync(files)).bytes);
    const grid = decode(out[gridPath]);
    expect(formulaOf(grid, `D${rem}`)).toBe(`D45-D50-D57+C${rem}`);
  });

  it("the income totals repeat the last month's pattern too", async () => {
    // Como a folha de 2026: so os ultimos meses somam Dividends e Interest no
    // total. Os primeiros sao uma formula partilhada que os deixa de fora.
    const source = await buildTransactionsBook();
    const files = unzipSync(source);
    const gridPath = resolveWorkbookParts(files).grid.path;
    const row = TX_ROWS.incomeTotal;
    let xml = decode(files[gridPath]);
    for (const col of MONTH_COLS.slice(0, 9)) {
      const f =
        col === "C" ? `<f t="shared" ref="C${row}:K${row}" si="77">SUM(C40:C41)</f>` : `<f t="shared" si="77"/>`;
      xml = xml.replace(new RegExp(`(<c r="${col}${row}"[^>]*>)<f>[^<]*</f>`), (_, open) => `${open}${f}`);
    }
    expect(xml).toContain(`<f t="shared" si="77"/>`);
    files[gridPath] = encode(xml);

    const out = unzipSync(buildNextYearWorkbook(zipSync(files)).bytes);
    const grid = decode(out[gridPath]);
    for (const col of MONTH_COLS) {
      expect(formulaOf(grid, `${col}${row}`)).toBe(`SUM(${col}40:${col}43)`);
      expect(cacheOf(grid, `${col}${row}`)).toBe("0");
    }
    expect(cellXml(grid, `D${row}`)).not.toMatch(/t="shared"/);
    expect(formulaOf(grid, `O${row}`)).toBe(formulaOf(decode(files[gridPath]), `O${row}`));
  });

  it("ExcelJS reads the result and Chart Data is untouched", async () => {
    const wb = await load(r.bytes);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Personal Budget", "Transactions", "Chart Data"]);
    const chart = resolveWorkbookParts(r.files).sheets.find((s) => s.name === "Chart Data");
    expect(r.files[chart.path]).toEqual(r.sourceFiles[chart.path]);
  });

  it("asks Excel to recalculate and has no calcChain", () => {
    expect(decode(r.files["xl/workbook.xml"])).toMatch(/fullCalcOnLoad="1"/);
    expect(r.files["xl/calcChain.xml"]).toBeUndefined();
  });

  it("round trip: a January expense written by the app lands in row 3, not 4", async () => {
    const written = await applyExpenses(r.bytes, [
      {
        section: "expenses",
        group: "Daily Living",
        name: "Groceries",
        month: 1,
        amount: 4.4,
        note: "Pao",
        date: "2027-01-05",
      },
    ]);
    const files = unzipSync(written);
    const parts = resolveWorkbookParts(files);
    const table = decode(files[parts.transactions.tablePath]);
    expect(readTableInfo(table).ref).toBe("B2:F3");

    const ws = (await load(written)).getWorksheet("Transactions");
    expect(ws.getCell("D3").value).toBe("Groceries");
    expect(ws.getCell("F3").value).toBe(4.4);
    expect((ws.getCell("C3").value as { result: string }).result).toBe("JAN");
    expect(ws.getCell("D4").value ?? null).toBeNull();

    const grid = decode(files[parts.grid.path]);
    expect(cacheOf(grid, `C${TX_ROWS.Groceries}`)).toBe("4.4");
  });

  it("the backend parser reads every category and the zero checksums", async () => {
    // Cada celula sai <f>SUMIFS(..)</f><v>0</v>. O cell.value do exceljs
    // larga o result quando e zero; sem o fallback ao cell.result o parser
    // lia todas as categorias como cabecalhos de grupo e o primeiro import do
    // ano novo era recusado.
    const parsed = await parseBudgetWorkbook(Buffer.from(r.bytes), 2027);

    // Income e Savings nao tem cabecalho de grupo no fixture.
    expect(parsed.categories.map((c) => `${c.section}/${c.group}/${c.name}`)).toEqual([
      "income//Salary",
      "income//Other Income",
      "income//Dividends",
      "income//Interest",
      "savings//Savings and Investments",
      "expenses/Daily Living/Groceries",
      "expenses/Daily Living/Clothing and Shoes",
    ]);

    const zeros = Array(12).fill(0);
    for (const section of ["income", "savings", "expenses"] as const) {
      expect(parsed.checksums.sections[section].months).toEqual(zeros);
    }
    expect(parsed.checksums.groups["expenses/Daily Living"]?.months).toEqual(zeros);

    // O M41 escrito a mao na fonte volta a ser SUMIFS: nada por contar.
    expect(parsed.cells).toEqual([]);
    expect(parsed.notCounted).toEqual([]);
    expect(parsed.parcelMismatches).toEqual([]);
  });

  it("drops the source's filter and sort, which point at rows that are gone", async () => {
    // Como o 2026 real: filtro de NOV/DEC no Month e uma ordenacao guardada.
    const files = unzipSync(await buildTransactionsBook());
    const tablePath = resolveWorkbookParts(files).transactions.tablePath;
    const table = decode(files[tablePath]).replace(
      /<autoFilter\b([^>]*?)\/>/,
      '<autoFilter$1><filterColumn colId="1"><filters><filter val="DEC"/><filter val="NOV"/></filters></filterColumn></autoFilter>' +
        '<sortState ref="C8:F12"><sortCondition descending="1" ref="F2:F40"/></sortState>'
    );
    expect(table).toContain("<sortState");
    files[tablePath] = encode(table);

    const out = unzipSync(buildNextYearWorkbook(zipSync(files)).bytes);
    const next = decode(out[tablePath]);
    expect(next).not.toContain("sortState");
    expect(next).not.toContain("filterColumn");
    expect(/<autoFilter\b[^>]*\bref="B2:F3"[^>]*\/>/.test(next)).toBe(true);
  });

  it("refuses a source without the Transactions table", () => {
    const old = new Uint8Array(
      readFileSync(path.resolve(__dirname, "__fixtures__/budget-2026.xlsx"))
    );
    expect(() => buildNextYearWorkbook(old)).toThrow(NotTransactionsFormatError);
  });
});

describe("Not counted placement", () => {
  it("does not go under a chart", async () => {
    const source = await buildTransactionsBook();
    const files = unzipSync(source);
    const gridPath = resolveWorkbookParts(files).grid.path;
    const relsPath = gridPath.replace(/([^/]+)$/, "_rels/$1.rels");
    // Um grafico ancorado de F9 a I10 (as ancoras contam a partir de 0).
    files[relsPath] = encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>' +
        "</Relationships>"
    );
    files["xl/drawings/drawing1.xml"] = encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing">' +
        "<xdr:twoCellAnchor><xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>8</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>" +
        "<xdr:to><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>9</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to></xdr:twoCellAnchor>" +
        "</xdr:wsDr>"
    );
    const out = unzipSync(buildNextYearWorkbook(zipSync(files)).bytes);
    const grid = decode(out[gridPath]);
    expect(cellXml(grid, "F9")).toBeNull();
    expect(cellXml(grid, "F10")).toBeNull();
    expect(cellXml(grid, "F11")).toContain("Not counted");
    expect(formulaOf(grid, "H11")).toContain("SUM(Transactions[Amount])");
  });

  it("a book this code produced keeps one Not counted row, with its value rewritten", async () => {
    const source = await buildTransactionsBook();
    const gridPath = resolveWorkbookParts(unzipSync(source)).grid.path;
    const y1 = buildNextYearWorkbook(source).bytes;

    // Na fonte do ano seguinte a cache do valor ja nao e zero.
    const files = unzipSync(y1);
    files[gridPath] = encode(
      decode(files[gridPath]).replace(/(<c r="H9"[^>]*>[\s\S]*?<v>)0(<\/v>)/, "$112.5$2")
    );
    const y2 = buildNextYearWorkbook(zipSync(files)).bytes;
    const grid = decode(unzipSync(y2)[gridPath]);

    expect((grid.match(/>Not counted</g) ?? []).length).toBe(1);
    expect(cellXml(grid, "F9")).toContain("Not counted");
    expect(cellXml(grid, "F10")).toBeNull();
    expect(formulaOf(grid, "H9")).toBe(
      `SUM(Transactions[Amount])-(O${TX_ROWS.incomeTotal}+O${TX_ROWS.savingsTotal}+O${TX_ROWS.expensesTotal})`
    );
    expect(cacheOf(grid, "H9")).toBe("0");
    // As fusoes nao se repetem.
    expect((grid.match(/<mergeCell ref="F9:G9"\/>/g) ?? []).length).toBe(1);
    expect((grid.match(/<mergeCell\b[^>]*\bref="F10:/g) ?? []).length).toBe(0);
    const count = /<mergeCells\b[^>]*\bcount="(\d+)"/.exec(grid);
    expect(Number(count[1])).toBe((grid.match(/<mergeCell\b/g) ?? []).length);
  });
});

describe("showCreateNextYear", () => {
  it("offers the next year from December 1st", () => {
    expect(showCreateNextYear("2026-12-01", [2025, 2026])).toBe(2027);
  });

  it("not before December", () => {
    expect(showCreateNextYear("2026-11-30", [2026])).toBeNull();
  });

  it("not when the next year already exists", () => {
    expect(showCreateNextYear("2026-12-15", [2026, 2027])).toBeNull();
  });

  it("still offers the year after New Year if it was never created", () => {
    expect(showCreateNextYear("2027-01-02", [2025, 2026])).toBe(2027);
    expect(showCreateNextYear("2027-06-10", [2025, 2026])).toBe(2027);
  });

  it("not once the current year exists, outside December", () => {
    expect(showCreateNextYear("2027-01-02", [2026, 2027])).toBeNull();
  });

  it("not the current year when there is no earlier one to start from", () => {
    expect(showCreateNextYear("2027-01-02", [])).toBeNull();
  });
});
