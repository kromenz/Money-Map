import ExcelJS from "exceljs";

type Row =
  | { kind: "sectionStart"; label: string }
  | { kind: "groupHeader"; label: string; annuallyLabel?: boolean }
  | { kind: "subtotal"; months: (number | null)[] }
  | { kind: "sectionTotal"; months: (number | null)[] }
  | {
      kind: "category";
      label: string;
      months: (number | { formula: string; result: number } | null)[];
      /** Cache do anual em desacordo com os meses, como acontece no ficheiro real. */
      staleAnnual?: number | null;
    }
  | {
      /** Categoria cujos doze meses sao SUMIFS sobre a tabela Transactions. */
      kind: "tableCategory";
      label: string;
      /** A cache de cada mes, 12 posicoes. */
      cache: number[];
      shared: boolean;
    }
  | { kind: "blank" };

/** Uma linha da tabela Transactions do fixture. */
export type FixtureTxRow = {
  date?: Date;
  /** Texto escrito a mao (2026) ou formula com o resultado em cache (2027). */
  month: string | { formula: string; result: string };
  category: string;
  description?: string;
  /** null deixa a celula vazia: uma linha toda em branco. */
  amount: number | { formula: string; result: number } | null;
};

export type FixtureTransactions = {
  rows: FixtureTxRow[];
  /**
   * Cache a forcar na celula de Groceries de um mes (1..12), em desacordo com
   * as linhas. E o caso de um livro gravado por um programa que nao recalcula.
   */
  staleCache?: Record<number, number>;
  /** Os SUMIFS de Groceries ficam como formula partilhada a partir da coluna C. */
  sharedSumifs?: boolean;
};

/** A categoria do fixture que soma a tabela. */
export const TABLE_CATEGORY = "Groceries";

const MONTH_LABELS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN",
                      "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

function txMonth(row: FixtureTxRow): string {
  return typeof row.month === "string" ? row.month : row.month.result;
}

function txAmount(row: FixtureTxRow): number {
  if (row.amount === null) return 0;
  return typeof row.amount === "number" ? row.amount : row.amount.result;
}

/** A soma das linhas de uma categoria por mes, como o SUMIFS a calcula. */
function sumifsCache(rows: FixtureTxRow[], category: string): number[] {
  return MONTH_LABELS.map((label) =>
    rows
      .filter(
        (r) =>
          r.category.toLowerCase() === category.toLowerCase() &&
          txMonth(r).toUpperCase() === label
      )
      .reduce((acc, r) => acc + txAmount(r), 0)
  );
}

function colLetter(col: number): string {
  return String.fromCharCode(64 + col);
}

function sum(values: (number | { result: number } | null)[]): number {
  return values.reduce<number>((acc, v) => {
    if (v === null) return acc;
    return acc + (typeof v === "number" ? v : v.result);
  }, 0);
}

/**
 * O Excel omite o valor em cache das celulas de formula quando o resultado e
 * zero, e usa formulas partilhadas que nao guardam resultado proprio. Uma
 * fixture que escreve numeros literais nunca produz esse estado -- foi por isso
 * que o bug das categorias a zeros sobreviveu aos testes.
 *
 * cached === null  -> celula de formula sem <v>, como o Excel faz quando da 0
 * cached === numero -> celula de formula com valor em cache
 */
function formulaCell(cached: number | null) {
  return cached === null
    ? { formula: "SUM(C1:N1)" }
    : { formula: "SUM(C1:N1)", result: cached };
}

/** Doze meses. As posicoes nao preenchidas ficam a zero, como no template. */
function twelveMonths(
  values: (number | { formula: string; result: number } | null)[]
): (number | { formula: string; result: number })[] {
  const out: (number | { formula: string; result: number })[] = [];
  for (let i = 0; i < 12; i += 1) {
    const v = values[i];
    out.push(v === null || v === undefined ? 0 : v);
  }
  return out;
}

/**
 * Reproduz o layout do template "Personal Budget" da Microsoft:
 * linha de cabecalho com JAN..DEZ nas colunas 3..14, total anual na 15.
 */
export async function buildFixtureWorkbook(
  options: {
    /**
     * Escreve "Total <grupo>" na linha de subtotal de cada grupo, em vez de a
     * deixar sem rotulo. E como a folha de 2026 passou a vir; o resto da
     * estrutura e o mesmo, portanto o que se le tem de ser igual.
     */
    namedSubtotals?: boolean;
    /**
     * O formato de 2026: um segundo separador com a tabela Transactions, e um
     * grupo "Daily Living" com a categoria Groceries cujos meses sao SUMIFS
     * sobre ela. O resto da grelha fica com os valores literais de sempre --
     * sao as celulas sem SUMIFS, que continuam a ler-se pela formula.
     */
    transactions?: FixtureTransactions;
  } = {}
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Personal Budget");

  const tx = options.transactions;
  // A cache da linha de Groceries: a soma das linhas, salvo onde o teste a
  // quer em desacordo.
  const groceries = tx ? sumifsCache(tx.rows, TABLE_CATEGORY) : [];
  if (tx?.staleCache) {
    for (const [month, value] of Object.entries(tx.staleCache)) {
      groceries[Number(month) - 1] = value;
    }
  }
  // Os totais da seccao de despesas passam a contar com Groceries, para a
  // folha continuar coerente consigo mesma.
  const expensesTotal = [134.78, 20, ...Array(10).fill(0)].map(
    (v, i) => Math.round((v + (groceries[i] ?? 0)) * 100) / 100
  );
  const dailyLiving: Row[] = tx
    ? [
        { kind: "groupHeader", label: "Daily Living" },
        {
          kind: "tableCategory",
          label: TABLE_CATEGORY,
          cache: groceries,
          shared: tx.sharedSumifs === true,
        },
        { kind: "subtotal", months: groceries },
      ]
    : [];

  const rows: Row[] = [
    { kind: "blank" },
    { kind: "blank" },

    { kind: "sectionStart", label: "Income" },
    { kind: "blank" },
    {
      kind: "category",
      label: "Salario",
      months: [1150, { formula: "1150-1052.15+261.36", result: 359.21 }],
    },
    // negativo dentro do Income: desconto, nao despesa
    { kind: "category", label: "IRS", months: [-100, -100] },
    // categoria sem dados nenhuns: doze zeros e anual sem cache. E este o caso
    // que o parser antigo lia como cabecalho de grupo.
    { kind: "category", label: "Real Vida", months: [] },
    { kind: "category", label: "Other", months: [54.7, null] },
    { kind: "sectionTotal", months: [1104.7, 259.21] },

    { kind: "blank" },
    { kind: "sectionStart", label: "Savings" },
    { kind: "blank" },
    { kind: "category", label: "Savings and Investments", months: [0, 200] },
    { kind: "category", label: "Other", months: [] },
    { kind: "sectionTotal", months: [0, 200] },

    { kind: "blank" },
    { kind: "sectionStart", label: "Expenses" },

    // Primeiro grupo: leva o rotulo "Annually" na coluna 15, como no real.
    { kind: "groupHeader", label: "Home", annuallyLabel: true },
    { kind: "category", label: "Mortgage / Rent", months: [] },
    { kind: "subtotal", months: [0, 0] },

    // Segundo grupo: SEM "Annually". Se a classificacao depender desse texto,
    // este grupo parte.
    { kind: "groupHeader", label: "Personal and Family" },
    {
      kind: "category",
      label: "Tecnology",
      months: [{ formula: "42.88+11.39+54.97", result: 109.24 }, 20],
    },
    // reembolso netado: compra menos devolucao
    {
      kind: "category",
      label: "Temu",
      months: [{ formula: "27.16-14.99", result: 12.17 }, null],
    },
    // cache do anual em desacordo com os meses (soma 8.37, cache diz 999)
    { kind: "category", label: "Gym", months: [8.37, 0], staleAnnual: 999 },
    { kind: "subtotal", months: [129.78, 20] },
    // linha em branco DENTRO do grupo, DEPOIS do subtotal: se o guard
    // hasMonths faltar, esta linha reescreve o checksum ja gravado com nulls.
    { kind: "blank" },

    // Grupo chamado "Other", logo a seguir a categorias chamadas "Other".
    { kind: "groupHeader", label: "Other" },
    { kind: "category", label: "Miscellaneous Expenses", months: [5, 0] },
    { kind: "category", label: "Other", months: [] },
    { kind: "subtotal", months: [5, 0] },

    ...dailyLiving,

    { kind: "sectionTotal", months: tx ? expensesTotal : [134.78, 20] },
  ];

  // Linha 1: cabecalho dos meses.
  MONTH_LABELS.forEach((m, i) => {
    ws.getCell(1, 3 + i).value = m;
  });

  let r = 2;
  let currentGroup = "";
  for (const row of rows) {
    switch (row.kind) {
      case "blank":
        break;
      case "sectionStart":
        ws.getCell(r, 2).value = row.label;
        break;
      case "groupHeader":
        currentGroup = row.label;
        // Cabecalho de grupo: rotulo e NENHUMA celula de mes. E a ausencia de
        // meses que o distingue de uma categoria, nao o texto "Annually" --
        // no ficheiro real so o primeiro grupo de cada seccao o tem.
        ws.getCell(r, 2).value = row.label;
        if (row.annuallyLabel) ws.getCell(r, 15).value = "Annually";
        break;
      case "subtotal":
      case "sectionTotal": {
        if (row.kind === "sectionTotal") ws.getCell(r, 2).value = "Monthly Totals";
        if (row.kind === "subtotal" && options.namedSubtotals) {
          ws.getCell(r, 2).value = `Total ${currentGroup}`;
        }
        // Os subtotais no ficheiro real sao formulas partilhadas, e quando dao
        // zero o Excel nao guarda valor em cache (linha 51 do 2026.xlsx). E
        // este o caso que deixa um escopo por comparar, em vez de o comparar
        // contra um zero inventado.
        for (let i = 0; i < 12; i += 1) {
          const v = row.months[i] ?? 0;
          ws.getCell(r, 3 + i).value = formulaCell(v || null) as ExcelJS.CellValue;
        }
        ws.getCell(r, 15).value = formulaCell(sum(row.months) || null) as ExcelJS.CellValue;
        break;
      }
      case "category": {
        ws.getCell(r, 2).value = row.label;
        twelveMonths(row.months).forEach((v, i) => {
          ws.getCell(r, 3 + i).value = v as ExcelJS.CellValue;
        });
        // O anual e informativo. staleAnnual permite reproduzir a cache
        // obsoleta que existe no ficheiro real (linha 82 do 2026.xlsx).
        const cached =
          row.staleAnnual !== undefined ? row.staleAnnual : sum(row.months) || null;
        ws.getCell(r, 15).value = formulaCell(cached) as ExcelJS.CellValue;
        break;
      }
      case "tableCategory": {
        ws.getCell(r, 2).value = row.label;
        const master = `C${r}`;
        for (let i = 0; i < 12; i += 1) {
          const col = 3 + i;
          const result = row.cache[i];
          const formula =
            `SUMIFS(Transactions[Amount],Transactions[Category],$B${r},` +
            `Transactions[Month],${colLetter(col)}$1)`;
          let value: unknown;
          if (!row.shared) value = { formula, result };
          else if (i === 0) {
            value = { formula, result, shareType: "shared", ref: `C${r}:N${r}` };
          } else value = { sharedFormula: master, result };
          ws.getCell(r, col).value = value as ExcelJS.CellValue;
        }
        ws.getCell(r, 15).value = formulaCell(
          sum(row.cache) || null
        ) as ExcelJS.CellValue;
        break;
      }
    }
    r += 1;
  }

  if (tx) {
    const sheet = wb.addWorksheet("Transactions");
    sheet.addTable({
      name: "Transactions",
      ref: "B2",
      headerRow: true,
      columns: [
        { name: "Date" },
        { name: "Month" },
        { name: "Category" },
        { name: "Description" },
        { name: "Amount" },
      ],
      rows: tx.rows.map((t) => [
        t.date ?? null,
        t.month,
        t.category,
        t.description ?? null,
        t.amount,
      ]) as unknown as ExcelJS.CellValue[][],
    });
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
