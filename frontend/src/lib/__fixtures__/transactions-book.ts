import ExcelJS from "exceljs";
import { unzipSync, zipSync } from "fflate";
import { excelSerial } from "../excel-date";
import { resolveWorkbookParts } from "../xlsx-parts";

/**
 * Um livro sintetico no formato de 2026: a grelha `Personal Budget` soma a
 * tabela `Transactions` com SUMIFS, e um terceiro separador (`Chart Data`) le
 * a grelha. Gerado em memoria, nunca a partir do ficheiro real.
 *
 * A estrutura segue a folha de 2026 em ponto pequeno: os meses na linha 36
 * (com SEPT), as tres seccoes com "Monthly Totals", um grupo de despesas com
 * subtotal "Total <grupo>", a linha "Monthly remaining" e o bloco "Yearly
 * Summary" la em cima.
 */

export type TxRow = {
  /** YYYY-MM-DD. Sem data, a celula fica vazia (como a maioria das linhas de 2026). */
  date?: string;
  /**
   * O texto do mes, como na grelha: "JAN" ... "SEPT" ... "DEC". Com
   * `monthFormula` e a cache da formula, tal e qual -- o fixture nao a deduz
   * da data.
   */
  month: string;
  category: string;
  description?: string;
  amount: number | { formula: string; result: number };
};

export type TransactionsBookOptions = {
  /** As linhas da tabela. Por omissao, DEFAULT_TX_ROWS. */
  rows?: TxRow[];
  /** Celulas de categoria com um valor escrito a mao em vez do SUMIFS. Ex.: { M41: 450 }. */
  typedCells?: Record<string, number>;
  /** A coluna Month calculada a partir da Date, como no livro de 2027. */
  monthFormula?: boolean;
  /** Os SUMIFS de cada linha como formula partilhada, a partir da coluna C. */
  sharedSumifs?: boolean;
  /** Linhas vazias no fim da tabela, depois das linhas de dados. */
  trailingEmptyRows?: number;
};

export const MONTH_LABELS = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEPT", "OCT", "NOV", "DEC",
] as const;

/** As linhas da grelha deste fixture. */
export const TX_ROWS = {
  header: 36,
  income: 38,
  Salary: 40,
  "Other Income": 41,
  Dividends: 42,
  Interest: 43,
  incomeTotal: 45,
  savings: 47,
  "Savings and Investments": 48,
  savingsTotal: 50,
  expenses: 52,
  "Daily Living": 53,
  Groceries: 54,
  "Clothing and Shoes": 55,
  "Total Daily Living": 56,
  expensesTotal: 57,
  remaining: 60,
} as const;

/** Primeira linha de dados da tabela; o cabecalho fica na 2. */
export const TX_FIRST_DATA_ROW = 3;

export const DEFAULT_TX_ROWS: TxRow[] = [
  { date: "2026-01-03", month: "JAN", category: "Salary", description: "Ordenado", amount: 1500 },
  { date: "2026-01-05", month: "JAN", category: "Groceries", description: "Mercado", amount: 42.5 },
  { month: "JAN", category: "Groceries", amount: 17.3 },
  { date: "2026-01-20", month: "JAN", category: "Savings and Investments", amount: 200 },
  { date: "2026-02-03", month: "FEB", category: "Salary", amount: 1500 },
  { date: "2026-02-14", month: "FEB", category: "Clothing and Shoes", description: "Casaco", amount: 59.99 },
  { month: "MAR", category: "Other Income", description: "Venda", amount: { formula: "409+9", result: 418 } },
  { date: "2026-09-10", month: "SEPT", category: "Groceries", amount: 30 },
  { date: "2026-11-02", month: "NOV", category: "Other Income", amount: 25 },
  { date: "2026-11-30", month: "NOV", category: "Interest", description: "T212 juros 2026-11", amount: 1.23 },
  { date: "2026-12-01", month: "DEC", category: "Dividends", amount: 3.21 },
];

const INCOME = ["Salary", "Other Income", "Dividends", "Interest"] as const;
const SAVINGS = ["Savings and Investments"] as const;
const DAILY_LIVING = ["Groceries", "Clothing and Shoes"] as const;
const CATEGORIES = [...INCOME, ...SAVINGS, ...DAILY_LIVING];

const FIRST_MONTH_COL = 3; // C
const DATE_FORMAT = "yyyy-mm-dd";
const AMOUNT_FORMAT = "#,##0.00";
const NEXT_ROW_TEXT = "➕ Go to next empty row";

const col = (c: number) => String.fromCharCode(64 + c);
const monthCol = (i: number) => col(FIRST_MONTH_COL + i);

function amountOf(row: TxRow): number {
  return typeof row.amount === "number" ? row.amount : row.amount.result;
}

function sumifsFormula(row: number, monthIndex: number): string {
  return (
    `SUMIFS(Transactions[Amount],Transactions[Category],$B${row},` +
    `Transactions[Month],${monthCol(monthIndex)}$${TX_ROWS.header})`
  );
}

/**
 * A coluna Month calculada, como o Excel a guarda no ficheiro: o `[@Date]` que
 * se escreve no Excel fica `Transactions[[#This Row],[Date]]` no XML. Os
 * rotulos vem do cabecalho da grelha, e escreve-se CHOOSE e nao TEXT(...,"mmm"),
 * que depende da lingua do Excel.
 */
export function monthColumnFormula(labels: readonly string[] = MONTH_LABELS): string {
  const date = "Transactions[[#This Row],[Date]]";
  const choices = labels.map((l) => `"${l}"`).join(",");
  return `IF(${date}="","",CHOOSE(MONTH(${date}),${choices}))`;
}

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** O que o SUMIFS da celula (categoria, mes) da, com as regras do Excel (sem maiusculas). */
function sumifs(rows: TxRow[], category: string, monthLabel: string): number {
  let total = 0;
  for (const r of rows) {
    if (r.category.toLowerCase() !== category.toLowerCase()) continue;
    if (r.month.toLowerCase() !== monthLabel.toLowerCase()) continue;
    total += amountOf(r);
  }
  return total;
}

/**
 * Gera o livro e devolve os bytes do .xlsx.
 *
 * O ExcelJS escreve quase tudo. A `calculatedColumnFormula` da tabela nao a
 * sabe escrever, por isso entra depois por cirurgia no XML, com o fflate.
 */
export async function buildTransactionsBook(
  opts: TransactionsBookOptions = {}
): Promise<Uint8Array> {
  const rows = opts.rows ?? DEFAULT_TX_ROWS;
  const typed = opts.typedCells ?? {};
  // Uma tabela do Excel precisa de pelo menos uma linha de dados.
  const trailing = Math.max(opts.trailingEmptyRows ?? 0, rows.length === 0 ? 1 : 0);

  const categoryRows = new Set<number>(CATEGORIES.map((c) => TX_ROWS[c]));
  for (const ref of Object.keys(typed)) {
    const m = /^([C-N])(\d+)$/.exec(ref);
    if (!m || !categoryRows.has(Number(m[2]))) {
      throw new Error(`typedCells: ${ref} nao e uma celula de categoria do fixture`);
    }
  }

  const wb = new ExcelJS.Workbook();
  const grid = wb.addWorksheet("Personal Budget");
  const tx = wb.addWorksheet("Transactions");
  const chart = wb.addWorksheet("Chart Data");

  // --- Grelha ---------------------------------------------------------------

  // values[linha][mes] -- o que cada celula vale depois de o Excel calcular.
  const values: Record<number, number[]> = {};

  grid.getCell("B2").value = "Personal Budget";
  MONTH_LABELS.forEach((label, i) => {
    grid.getCell(TX_ROWS.header, FIRST_MONTH_COL + i).value = label;
  });

  const annual = (r: number) => {
    const result = values[r].reduce((a, b) => a + b, 0);
    grid.getCell(`O${r}`).value = { formula: `SUM(C${r}:N${r})`, result };
  };

  const writeCategory = (name: (typeof CATEGORIES)[number]) => {
    const r = TX_ROWS[name];
    grid.getCell(`B${r}`).value = name;
    values[r] = [];
    // O mestre da formula partilhada e a primeira celula sem valor a mao.
    let master: string | null = null;
    MONTH_LABELS.forEach((label, i) => {
      const ref = `${monthCol(i)}${r}`;
      const cell = grid.getCell(ref);
      if (typed[ref] !== undefined) {
        cell.value = typed[ref];
        values[r].push(typed[ref]);
        return;
      }
      const result = sumifs(rows, name, label);
      values[r].push(result);
      if (!opts.sharedSumifs) {
        cell.value = { formula: sumifsFormula(r, i), result };
      } else if (master === null) {
        master = ref;
        cell.value = {
          formula: sumifsFormula(r, i),
          result,
          shareType: "shared",
          ref: `${ref}:N${r}`,
        } as ExcelJS.CellValue;
      } else {
        cell.value = { sharedFormula: master, result } as ExcelJS.CellValue;
      }
    });
    annual(r);
  };

  const writeTotal = (r: number, label: string, formulaOf: (c: string) => string, from: number[]) => {
    if (label !== "") grid.getCell(`B${r}`).value = label;
    values[r] = [];
    MONTH_LABELS.forEach((_, i) => {
      const result = from.reduce((acc, src) => acc + values[src][i], 0);
      values[r].push(result);
      grid.getCell(`${monthCol(i)}${r}`).value = { formula: formulaOf(monthCol(i)), result };
    });
    annual(r);
  };

  grid.getCell(`B${TX_ROWS.income}`).value = "Income";
  grid.getCell(`O${TX_ROWS.income}`).value = "Annually";
  INCOME.forEach(writeCategory);
  writeTotal(
    TX_ROWS.incomeTotal,
    "Monthly Totals",
    (c) => `SUM(${c}${TX_ROWS.Salary}:${c}${TX_ROWS.Interest})`,
    INCOME.map((n) => TX_ROWS[n])
  );

  grid.getCell(`B${TX_ROWS.savings}`).value = "Savings";
  SAVINGS.forEach(writeCategory);
  writeTotal(
    TX_ROWS.savingsTotal,
    "Monthly Totals",
    (c) => `SUM(${c}${TX_ROWS["Savings and Investments"]}:${c}${TX_ROWS["Savings and Investments"]})`,
    SAVINGS.map((n) => TX_ROWS[n])
  );

  grid.getCell(`B${TX_ROWS.expenses}`).value = "Expenses";
  // Cabecalho de grupo: rotulo e nenhuma celula de mes.
  grid.getCell(`B${TX_ROWS["Daily Living"]}`).value = "Daily Living";
  DAILY_LIVING.forEach(writeCategory);
  writeTotal(
    TX_ROWS["Total Daily Living"],
    "Total Daily Living",
    (c) => `SUM(${c}${TX_ROWS.Groceries}:${c}${TX_ROWS["Clothing and Shoes"]})`,
    DAILY_LIVING.map((n) => TX_ROWS[n])
  );
  writeTotal(
    TX_ROWS.expensesTotal,
    "Monthly Totals",
    (c) => `${c}${TX_ROWS["Total Daily Living"]}`,
    [TX_ROWS["Total Daily Living"]]
  );

  // Monthly remaining: traco ate marco, abril escrito a mao, e o padrao da
  // folha de 2026 dali em diante (receita - poupanca - despesa + mes anterior
  // - (dividendos + juros)).
  const rem = TX_ROWS.remaining;
  grid.getCell(`B${rem}`).value = "Monthly remaining";
  for (let i = 0; i < 3; i += 1) grid.getCell(`${monthCol(i)}${rem}`).value = "-";
  let carry = 120;
  grid.getCell(`${monthCol(3)}${rem}`).value = { formula: "100+20", result: carry };
  for (let i = 4; i < 12; i += 1) {
    const c = monthCol(i);
    const prev = monthCol(i - 1);
    carry =
      values[TX_ROWS.incomeTotal][i] -
      values[TX_ROWS.savingsTotal][i] -
      values[TX_ROWS.expensesTotal][i] +
      carry -
      (values[TX_ROWS.Dividends][i] + values[TX_ROWS.Interest][i]);
    grid.getCell(`${c}${rem}`).value = {
      formula:
        `${c}${TX_ROWS.incomeTotal}-${c}${TX_ROWS.savingsTotal}-${c}${TX_ROWS.expensesTotal}` +
        `+${prev}${rem}-(${c}${TX_ROWS.Dividends}+${c}${TX_ROWS.Interest})`,
      result: carry,
    };
  }

  // Yearly Summary, como no topo da folha real (rotulos em F:G, valores em H:I).
  const yearly = (r: number) => values[r].reduce((a, b) => a + b, 0);
  const summary: [number, string, string, number][] = [
    [4, "Income", `'Personal Budget'!O${TX_ROWS.incomeTotal}`, yearly(TX_ROWS.incomeTotal)],
    [5, "Savings", `'Personal Budget'!O${TX_ROWS.savingsTotal}`, yearly(TX_ROWS.savingsTotal)],
    [6, "Expenses", `'Personal Budget'!O${TX_ROWS.expensesTotal}`, yearly(TX_ROWS.expensesTotal)],
    [
      8,
      "Potential to Save",
      `(O${TX_ROWS.incomeTotal}-O${TX_ROWS.expensesTotal})*0.8`,
      (yearly(TX_ROWS.incomeTotal) - yearly(TX_ROWS.expensesTotal)) * 0.8,
    ],
  ];
  grid.getCell("F3").value = "Yearly Summary";
  grid.mergeCells("F3:I3");
  for (const [r, label, formula, result] of summary) {
    grid.getCell(`F${r}`).value = label;
    grid.mergeCells(`F${r}:G${r}`);
    grid.getCell(`H${r}`).value = { formula, result };
    grid.mergeCells(`H${r}:I${r}`);
  }

  // --- Transactions ---------------------------------------------------------

  const lastRow = TX_FIRST_DATA_ROW - 1 + rows.length + trailing;
  const monthFormula = monthColumnFormula();

  const tableRows: ExcelJS.CellValue[][] = rows.map((r) => [
    r.date === undefined ? null : excelSerial(r.date),
    opts.monthFormula ? { formula: monthFormula, result: r.month } : r.month,
    r.category,
    r.description ?? null,
    typeof r.amount === "number" ? r.amount : { formula: r.amount.formula, result: r.amount.result },
  ]);
  for (let i = 0; i < trailing; i += 1) {
    tableRows.push([
      null,
      opts.monthFormula ? { formula: monthFormula, result: "" } : null,
      null,
      null,
      null,
    ]);
  }

  tx.addTable({
    name: "Transactions",
    displayName: "Transactions",
    ref: "B2",
    headerRow: true,
    totalsRow: false,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: [
      { name: "Date", filterButton: true },
      { name: "Month", filterButton: true },
      { name: "Category", filterButton: true },
      { name: "Description", filterButton: true },
      { name: "Amount", filterButton: true },
    ],
    rows: tableRows,
  });

  // Estilos por coluna, tambem nas linhas vazias: e daqui que a escrita da app
  // copia o estilo da linha de cima.
  for (let r = TX_FIRST_DATA_ROW; r <= lastRow; r += 1) {
    tx.getCell(`B${r}`).numFmt = DATE_FORMAT;
    tx.getCell(`F${r}`).numFmt = AMOUNT_FORMAT;
  }

  tx.getCell("D1").value = {
    formula: `HYPERLINK("#'Transactions'!B"&(COUNTA($D$3:$D$${lastRow})+3),"${NEXT_ROW_TEXT}")`,
    result: NEXT_ROW_TEXT,
  };

  // --- Chart Data -----------------------------------------------------------

  chart.getCell("A1").value = "Category list (Transactions dropdown)";
  CATEGORIES.forEach((name, i) => {
    chart.getCell(`A${i + 2}`).value = name;
  });
  chart.getCell("C1").value = "Month";
  chart.getCell("D1").value = "Expenses";
  MONTH_LABELS.forEach((label, i) => {
    chart.getCell(`C${i + 2}`).value = {
      formula: `'Personal Budget'!${monthCol(i)}${TX_ROWS.header}`,
      result: label,
    };
    chart.getCell(`D${i + 2}`).value = {
      formula: `'Personal Budget'!${monthCol(i)}${TX_ROWS.expensesTotal}`,
      result: values[TX_ROWS.expensesTotal][i],
    };
  });

  const files = unzipSync(new Uint8Array(await wb.xlsx.writeBuffer()));
  const parts = resolveWorkbookParts(files);
  if (!parts.transactions) throw new Error("O ExcelJS nao escreveu a tabela Transactions");
  const tablePath = parts.transactions.tablePath;
  const tableXml = new TextDecoder().decode(files[tablePath]);
  files[tablePath] = new TextEncoder().encode(
    excelLikeTable(tableXml, opts.monthFormula ? monthFormula : null)
  );
  return zipSync(files);
}

/**
 * O XML da tabela como o Excel o grava.
 *
 * O ExcelJS escreve-a a sua maneira: um `<filterColumn>` por coluna dentro do
 * `<autoFilter>`, `totalsRowLabel`/`totalsRowFunction` em cada coluna e
 * `totalsRowShown="1"` sem linha de totais. O Excel grava `<autoFilter ref/>`
 * vazio, colunas so com id e nome, e `totalsRowShown="0"`. E esse o XML que a
 * escrita da app encontra no livro real, por isso e esse que o fixture tem.
 *
 * Com `monthFormula`, a coluna Month ganha a `calculatedColumnFormula`, que o
 * ExcelJS nao sabe escrever.
 */
function excelLikeTable(xml: string, monthFormula: string | null): string {
  let out = xml
    .replace(/<autoFilter\b([^>]*?)\s*>[\s\S]*?<\/autoFilter>/, "<autoFilter$1/>")
    .replace(/\s+totalsRowLabel="[^"]*"/g, "")
    .replace(/\s+totalsRowFunction="none"/g, "")
    .replace(/\btotalsRowShown="1"/, 'totalsRowShown="0"');
  if (monthFormula !== null) {
    const before = out;
    out = out.replace(
      /<tableColumn\b([^>]*\bname="Month"[^>]*?)\s*\/>/,
      `<tableColumn$1><calculatedColumnFormula>${xmlEscape(monthFormula)}</calculatedColumnFormula></tableColumn>`
    );
    if (out === before) throw new Error("Nao encontrei a coluna Month na tabela");
  }
  return out;
}
