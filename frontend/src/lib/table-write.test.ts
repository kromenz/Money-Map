import { describe, it, expect } from "vitest";
import { unzipSync, zipSync } from "fflate";
import ExcelJS from "exceljs";
import { appendTableRows, readTableInfo, type TableRowInput } from "./table-write";
import { resolveWorkbookParts } from "./xlsx-parts";
import { excelSerial } from "./excel-date";
import {
  buildTransactionsBook,
  DEFAULT_TX_ROWS,
  TX_FIRST_DATA_ROW,
  type TransactionsBookOptions,
} from "./__fixtures__/transactions-book";

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const encode = (s: string) => new TextEncoder().encode(s);

type Book = {
  files: Record<string, Uint8Array>;
  sheetPath: string;
  tablePath: string;
  sheetXml: string;
  tableXml: string;
};

async function book(opts: TransactionsBookOptions = {}): Promise<Book> {
  const files = unzipSync(await buildTransactionsBook(opts));
  const parts = resolveWorkbookParts(files);
  const sheetPath = parts.transactions.sheet.path;
  const tablePath = parts.transactions.tablePath;
  return {
    files,
    sheetPath,
    tablePath,
    sheetXml: decode(files[sheetPath]),
    tableXml: decode(files[tablePath]),
  };
}

async function load(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  return wb;
}

/** Grava o zip com as duas partes novas e le-o com o ExcelJS. */
async function roundTrip(b: Book, sheetXml: string, tableXml: string): Promise<ExcelJS.Worksheet> {
  const files = { ...b.files, [b.sheetPath]: encode(sheetXml), [b.tablePath]: encode(tableXml) };
  return (await load(zipSync(files))).getWorksheet("Transactions");
}

/** O XML de uma linha, ou null. */
function rowXml(sheetXml: string, r: number): string | null {
  const m = new RegExp(`<row\\b[^>]*?\\br="${r}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`).exec(sheetXml);
  return m ? m[0] : null;
}

/** As referencias das celulas de uma linha, pela ordem do XML. */
function cellRefs(row: string): string[] {
  return [...row.matchAll(/<c\b[^>]*?\br="([A-Z]+\d+)"/g)].map((m) => m[1]);
}

/** O atributo s de uma celula, ou null. */
function styleOf(sheetXml: string, ref: string): string | null {
  const m = new RegExp(`<c\\b[^>]*?\\br="${ref}"[^>]*?(?:/>|>)`).exec(sheetXml);
  if (!m) return null;
  const s = /\bs="(\d+)"/.exec(m[0]);
  return s ? s[1] : null;
}

const colIndex = (c: string) => [...c].reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0);

const entry: TableRowInput = {
  date: "2026-11-15",
  monthLabel: "NOV",
  category: "Groceries",
  description: "Mercado",
  amount: 12.34,
};

describe("readTableInfo", () => {
  it("le o ref e as colunas da tabela", async () => {
    const b = await book({ rows: DEFAULT_TX_ROWS.slice(0, 3), monthFormula: true });
    const info = readTableInfo(b.tableXml);

    expect(info.ref).toBe("B2:F5");
    expect(info.firstRow).toBe(2);
    expect(info.lastRow).toBe(5);
    expect(info.firstCol).toBe("B");
    expect(info.lastCol).toBe("F");
    expect(info.columns.map((c) => c.name)).toEqual([
      "Date",
      "Month",
      "Category",
      "Description",
      "Amount",
    ]);
    expect(info.columns[0].calculatedFormula).toBeNull();
    expect(info.columns[1].calculatedFormula).toBe(
      'IF(Transactions[[#This Row],[Date]]="","",CHOOSE(MONTH(Transactions[[#This Row],[Date]]),' +
        '"JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEPT","OCT","NOV","DEC"))'
    );
  });
});

describe("appendTableRows", () => {
  it("appends after the last row when there is no trailing empty row", async () => {
    const b = await book();
    const before = readTableInfo(b.tableXml);
    expect(before.lastRow).toBe(TX_FIRST_DATA_ROW - 1 + DEFAULT_TX_ROWS.length);

    const out = appendTableRows(b.sheetXml, b.tableXml, [entry]);

    expect(out.rowNumbers).toEqual([before.lastRow + 1]);
    const after = readTableInfo(out.tableXml);
    expect(after.lastRow).toBe(before.lastRow + 1);
    expect(after.ref).toBe(`B2:F${before.lastRow + 1}`);
    expect(out.tableXml).toContain(`<autoFilter ref="B2:F${before.lastRow + 1}"/>`);
    expect(out.sheetXml).toContain(`<dimension ref="B1:F${before.lastRow + 1}"/>`);
  });

  it("fills the trailing empty row first", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 3);
    const b = await book({ rows, trailingEmptyRows: 2 });
    const before = readTableInfo(b.tableXml);
    const firstEmpty = TX_FIRST_DATA_ROW + rows.length;

    const out = appendTableRows(b.sheetXml, b.tableXml, [entry]);

    expect(out.rowNumbers).toEqual([firstEmpty]);
    expect(out.tableXml).toBe(b.tableXml);
    expect(readTableInfo(out.tableXml).ref).toBe(before.ref);
  });

  it("several entries take consecutive rows, and stretch the table past the empty ones", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 3);
    const b = await book({ rows, trailingEmptyRows: 2 });
    const firstEmpty = TX_FIRST_DATA_ROW + rows.length;

    const out = appendTableRows(b.sheetXml, b.tableXml, [
      entry,
      { ...entry, amount: 1 },
      { ...entry, amount: 2 },
    ]);

    expect(out.rowNumbers).toEqual([firstEmpty, firstEmpty + 1, firstEmpty + 2]);
    expect(readTableInfo(out.tableXml).lastRow).toBe(firstEmpty + 2);
    expect(out.tableXml).toContain(`<autoFilter ref="B2:F${firstEmpty + 2}"/>`);
    expect(out.sheetXml).toContain(`<dimension ref="B1:F${firstEmpty + 2}"/>`);

    const ws = await roundTrip(b, out.sheetXml, out.tableXml);
    expect(ws.getCell(`F${firstEmpty}`).value).toBe(12.34);
    expect(ws.getCell(`F${firstEmpty + 1}`).value).toBe(1);
    expect(ws.getCell(`F${firstEmpty + 2}`).value).toBe(2);
  });

  it("never uses an empty row in the middle", async () => {
    const b = await book();
    // A linha 5 perde a Category e o Amount: fica vazia, no meio da tabela.
    const middle = rowXml(b.sheetXml, 5);
    const emptied = middle
      .replace(/<c r="D5"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/, "")
      .replace(/<c r="F5"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/, "");
    const sheetXml = b.sheetXml.replace(middle, () => emptied);
    const lastRow = readTableInfo(b.tableXml).lastRow;

    const out = appendTableRows(sheetXml, b.tableXml, [entry]);

    expect(out.rowNumbers).toEqual([lastRow + 1]);
  });

  it("an empty row in the middle does not count even with empty rows at the end", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 3);
    const b = await book({ rows, trailingEmptyRows: 1 });
    const middle = rowXml(b.sheetXml, 4);
    const emptied = middle
      .replace(/<c r="D4"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/, "")
      .replace(/<c r="F4"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/, "");
    const sheetXml = b.sheetXml.replace(middle, () => emptied);

    const out = appendTableRows(sheetXml, b.tableXml, [entry]);

    expect(out.rowNumbers).toEqual([TX_FIRST_DATA_ROW + rows.length]);
  });

  it("writes month as formula when the column is calculated", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 2);
    const b = await book({ rows, monthFormula: true, trailingEmptyRows: 1 });
    const out = appendTableRows(b.sheetXml, b.tableXml, [entry]);
    const r = out.rowNumbers[0];

    const month = new RegExp(`<c r="C${r}"[^>]*?>[\\s\\S]*?</c>`).exec(out.sheetXml)[0];
    expect(month).toContain('t="str"');
    expect(month).toMatch(/<f>IF\(Transactions\[\[#This Row\],\[Date\]\]=.*CHOOSE\(MONTH\(/);
    expect(month).not.toContain("<f>=");
    expect(month).toContain("<v>NOV</v>");

    const ws = await roundTrip(b, out.sheetXml, out.tableXml);
    const value = ws.getCell(`C${r}`).value as { formula: string; result: string };
    expect(value.formula).toContain("CHOOSE(MONTH(Transactions[[#This Row],[Date]])");
    expect(value.result).toBe("NOV");
  });

  it("writes month as text when the column is not calculated", async () => {
    const b = await book();
    const out = appendTableRows(b.sheetXml, b.tableXml, [{ ...entry, monthLabel: "SEPT" }]);
    const r = out.rowNumbers[0];

    expect(out.sheetXml).toMatch(
      new RegExp(`<c r="C${r}"[^>]*t="inlineStr"[^>]*><is><t xml:space="preserve">SEPT</t></is></c>`)
    );
    const ws = await roundTrip(b, out.sheetXml, out.tableXml);
    expect(ws.getCell(`C${r}`).value).toBe("SEPT");
  });

  it("escapes notes", async () => {
    const b = await book();
    const note = 'A & B <c> "d" çã';
    const out = appendTableRows(b.sheetXml, b.tableXml, [
      { ...entry, category: "R&D <x>", description: note },
    ]);
    const r = out.rowNumbers[0];

    expect(out.sheetXml).toContain("A &amp; B &lt;c&gt;");
    const ws = await roundTrip(b, out.sheetXml, out.tableXml);
    expect(ws.getCell(`E${r}`).value).toBe(note);
    expect(ws.getCell(`D${r}`).value).toBe("R&D <x>");
  });

  it("keeps cells ordered inside an existing row", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 2);
    const b = await book({ rows, trailingEmptyRows: 1 });
    const r = TX_FIRST_DATA_ROW + rows.length;
    // A linha vazia ja existe, so com B e F (os estilos): D e E entram no meio.
    expect(cellRefs(rowXml(b.sheetXml, r))).toEqual([`B${r}`, `F${r}`]);

    const out = appendTableRows(b.sheetXml, b.tableXml, [entry]);

    expect(out.rowNumbers).toEqual([r]);
    expect(cellRefs(rowXml(out.sheetXml, r))).toEqual([`B${r}`, `C${r}`, `D${r}`, `E${r}`, `F${r}`]);
    // Nenhuma celula repetida, e a linha continua so uma.
    expect(out.sheetXml.match(new RegExp(`<row\\b[^>]*?\\br="${r}"`, "g"))).toHaveLength(1);

    // Todas as linhas por ordem, e as celulas de cada uma por ordem de coluna.
    const rowNumbers = [...out.sheetXml.matchAll(/<row\b[^>]*?\br="(\d+)"/g)].map((m) => Number(m[1]));
    expect(rowNumbers).toEqual([...rowNumbers].sort((a, c) => a - c));
    for (const n of rowNumbers) {
      const cols = cellRefs(rowXml(out.sheetXml, n)).map((ref) => colIndex(/^[A-Z]+/.exec(ref)[0]));
      expect(cols).toEqual([...cols].sort((a, c) => a - c));
    }
  });

  it("keeps the spans of an existing row", async () => {
    const rows = DEFAULT_TX_ROWS.slice(0, 2);
    const b = await book({ rows, trailingEmptyRows: 1 });
    const r = TX_FIRST_DATA_ROW + rows.length;
    const open = /^<row\b[^>]*>/.exec(rowXml(b.sheetXml, r))[0];

    const out = appendTableRows(b.sheetXml, b.tableXml, [entry]);

    expect(rowXml(out.sheetXml, r).startsWith(open)).toBe(true);
  });

  it("copies styles from the row above", async () => {
    const b = await book();
    const lastRow = readTableInfo(b.tableXml).lastRow;
    const dateStyle = styleOf(b.sheetXml, `B${lastRow}`);
    const amountStyle = styleOf(b.sheetXml, `F${lastRow}`);
    expect(dateStyle).not.toBeNull();
    expect(amountStyle).not.toBeNull();

    const out = appendTableRows(b.sheetXml, b.tableXml, [entry, entry]);

    for (const r of out.rowNumbers) {
      expect(styleOf(out.sheetXml, `B${r}`)).toBe(dateStyle);
      expect(styleOf(out.sheetXml, `F${r}`)).toBe(amountStyle);
    }
  });

  it("on the first data row, keeps the cell's own style and not the header's", async () => {
    const b = await book({ rows: [] });
    const first = TX_FIRST_DATA_ROW;
    const dateStyle = styleOf(b.sheetXml, `B${first}`);
    expect(dateStyle).not.toBeNull();

    const out = appendTableRows(b.sheetXml, b.tableXml, [entry]);

    expect(out.rowNumbers).toEqual([first]);
    expect(styleOf(out.sheetXml, `B${first}`)).toBe(dateStyle);
    expect(styleOf(out.sheetXml, `D${first}`)).toBeNull();
  });

  it("writes the date as an Excel serial and the amount as a number", async () => {
    const b = await book();
    const out = appendTableRows(b.sheetXml, b.tableXml, [{ ...entry, amount: 0.1 + 0.2 }]);
    const r = out.rowNumbers[0];

    expect(out.sheetXml).toMatch(new RegExp(`<c r="B${r}"[^>]*><v>${excelSerial(entry.date)}</v></c>`));
    expect(out.sheetXml).toMatch(new RegExp(`<c r="F${r}"[^>]*><v>0.3</v></c>`));
  });

  it("without a description the Description cell has no text", async () => {
    const b = await book();
    const out = appendTableRows(b.sheetXml, b.tableXml, [{ ...entry, description: undefined }]);
    const r = out.rowNumbers[0];

    expect(rowXml(out.sheetXml, r)).not.toMatch(new RegExp(`<c r="E${r}"[^>]*>[\\s\\S]*?<is>`));
    const ws = await roundTrip(b, out.sheetXml, out.tableXml);
    expect(ws.getCell(`E${r}`).value).toBeNull();
  });

  it("creates the row in the right place when it does not exist", () => {
    const sheetXml =
      '<worksheet><dimension ref="B2:F3"/><sheetData>' +
      '<row r="2"><c r="B2" t="inlineStr"><is><t>Date</t></is></c></row>' +
      '<row r="3"><c r="B3" s="4"><v>46000</v></c><c r="D3" t="inlineStr"><is><t>X</t></is></c><c r="F3" s="5"><v>1</v></c></row>' +
      '<row r="9"><c r="H9"><v>7</v></c></row>' +
      "</sheetData></worksheet>";
    const tableXml =
      '<table id="1" name="Transactions" displayName="Transactions" ref="B2:F3" totalsRowShown="0">' +
      '<autoFilter ref="B2:F3"/><tableColumns count="5"><tableColumn id="1" name="Date"/>' +
      '<tableColumn id="2" name="Month"/><tableColumn id="3" name="Category"/>' +
      '<tableColumn id="4" name="Description"/><tableColumn id="5" name="Amount"/></tableColumns></table>';

    const out = appendTableRows(sheetXml, tableXml, [entry]);

    expect(out.rowNumbers).toEqual([4]);
    const rows = [...out.sheetXml.matchAll(/<row\b[^>]*?\br="(\d+)"/g)].map((m) => Number(m[1]));
    expect(rows).toEqual([2, 3, 4, 9]);
    expect(styleOf(out.sheetXml, "B4")).toBe("4");
    expect(styleOf(out.sheetXml, "F4")).toBe("5");
    expect(out.tableXml).toContain('ref="B2:F4"');
    expect(out.tableXml).toContain('<autoFilter ref="B2:F4"/>');
    // A dimensao ja ia ate a linha 3; passa a ir ate a 4. A linha 9 fora da dimensao nao e connosco.
    expect(out.sheetXml).toContain('<dimension ref="B2:F4"/>');
  });

  it("fills a self-closing row", () => {
    const sheetXml =
      '<worksheet><dimension ref="B2:F4"/><sheetData>' +
      '<row r="2"><c r="B2" t="inlineStr"><is><t>Date</t></is></c></row>' +
      '<row r="3"><c r="B3" s="4"><v>46000</v></c><c r="D3" t="inlineStr"><is><t>X</t></is></c><c r="F3"><v>1</v></c></row>' +
      '<row r="4" spans="2:6" customHeight="1"/>' +
      '<row r="5"><c r="H5"><v>7</v></c></row>' +
      "</sheetData></worksheet>";
    const tableXml =
      '<table id="1" name="Transactions" displayName="Transactions" ref="B2:F4" totalsRowShown="0">' +
      '<autoFilter ref="B2:F4"/><tableColumns count="5"><tableColumn id="1" name="Date"/>' +
      '<tableColumn id="2" name="Month"/><tableColumn id="3" name="Category"/>' +
      '<tableColumn id="4" name="Description"/><tableColumn id="5" name="Amount"/></tableColumns></table>';

    const out = appendTableRows(sheetXml, tableXml, [entry]);

    expect(out.rowNumbers).toEqual([4]);
    expect(out.tableXml).toBe(tableXml);
    const row = rowXml(out.sheetXml, 4);
    expect(row.startsWith('<row r="4" spans="2:6" customHeight="1">')).toBe(true);
    expect(cellRefs(row)).toEqual(["B4", "C4", "D4", "E4", "F4"]);
    expect(rowXml(out.sheetXml, 5)).toBe('<row r="5"><c r="H5"><v>7</v></c></row>');
  });

  it("keeps a shared-formula master in the Month cell of the row it fills", () => {
    const sheetXml =
      '<worksheet><dimension ref="B2:F5"/><sheetData>' +
      '<row r="2"><c r="B2" t="inlineStr"><is><t>Date</t></is></c></row>' +
      '<row r="3"><c r="B3"><v>46000</v></c><c r="C3" t="str"><f>M(B3)</f><v>NOV</v></c><c r="D3" t="inlineStr"><is><t>X</t></is></c><c r="F3"><v>1</v></c></row>' +
      '<row r="4"><c r="C4" t="str"><f t="shared" ref="C4:C5" si="0">M(B4)</f><v></v></c></row>' +
      '<row r="5"><c r="C5" t="str"><f t="shared" si="0"/><v></v></c></row>' +
      "</sheetData></worksheet>";
    const tableXml =
      '<table id="1" name="Transactions" displayName="Transactions" ref="B2:F5" totalsRowShown="0">' +
      '<autoFilter ref="B2:F5"/><tableColumns count="5"><tableColumn id="1" name="Date"/>' +
      '<tableColumn id="2" name="Month"><calculatedColumnFormula>M(Transactions[[#This Row],[Date]])</calculatedColumnFormula></tableColumn>' +
      '<tableColumn id="3" name="Category"/><tableColumn id="4" name="Description"/>' +
      '<tableColumn id="5" name="Amount"/></tableColumns></table>';

    const out = appendTableRows(sheetXml, tableXml, [entry]);

    expect(out.rowNumbers).toEqual([4]);
    const row = rowXml(out.sheetXml, 4);
    expect(row).toContain('<f t="shared" ref="C4:C5" si="0">M(B4)</f>');
    expect(row).toContain("<v>NOV</v>");
    expect(rowXml(out.sheetXml, 5)).toContain('<f t="shared" si="0"/>');
  });

  it("round trip: ExcelJS reads the new row and the new table ref", async () => {
    const b = await book({ monthFormula: true });
    const out = appendTableRows(b.sheetXml, b.tableXml, [entry]);
    const r = out.rowNumbers[0];

    const ws = await roundTrip(b, out.sheetXml, out.tableXml);
    expect(ws.getCell(`B${r}`).value).toEqual(new Date(Date.UTC(2026, 10, 15)));
    expect((ws.getCell(`C${r}`).value as { result: string }).result).toBe("NOV");
    expect(ws.getCell(`D${r}`).value).toBe("Groceries");
    expect(ws.getCell(`E${r}`).value).toBe("Mercado");
    expect(ws.getCell(`F${r}`).value).toBe(12.34);
    // As linhas de cima ficam como estavam.
    expect(ws.getCell("D3").value).toBe(DEFAULT_TX_ROWS[0].category);
    expect((ws.getCell("D1").value as { formula: string }).formula).toContain("COUNTA($D$3:");

    const table = ws.getTable("Transactions") as unknown as { table: { tableRef?: string; ref?: string } };
    const ref = table.table.tableRef ?? table.table.ref;
    expect(ref).toBe(`B2:F${r}`);
  });

  it("refuses a table without the expected columns", async () => {
    const b = await book();
    const tableXml = b.tableXml.replace('name="Amount"', 'name="Valor"');
    expect(() => appendTableRows(b.sheetXml, tableXml, [entry])).toThrow(/Amount/);
  });

  it("with no entries changes nothing", async () => {
    const b = await book();
    const out = appendTableRows(b.sheetXml, b.tableXml, []);
    expect(out).toEqual({ sheetXml: b.sheetXml, tableXml: b.tableXml, rowNumbers: [] });
  });
});
