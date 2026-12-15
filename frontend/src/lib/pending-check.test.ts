import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { checkBatch, missingRowReason, typedValueReason } from "./pending-check";
import { buildTransactionsBook } from "./__fixtures__/transactions-book";
import { SheetTargetError } from "./sheet-locate";
import type { YearBatch } from "./pending-plan";
import type { NewExpense } from "@/types/expense";
import { parseBudgetWorkbook } from "../../../backend/src/modules/budget/budget.parser";

const bytes = () =>
  new Uint8Array(
    readFileSync(path.resolve(__dirname, "__fixtures__/budget-2026.xlsx"))
  );

// Uma categoria que existe de facto na fixture, tirada do proprio parser para
// nao apodrecer se a fixture mudar.
async function realExpense(amount: number): Promise<NewExpense> {
  const parsed = await parseBudgetWorkbook(Buffer.from(bytes()), 2026);
  const c = parsed.categories.find((x) => x.section === "expenses");
  if (!c) throw new Error("a fixture nao tem nenhuma despesa");
  return { section: "expenses", group: c.group, name: c.name, month: 3, date: "2026-03-01", amount };
}

const ghost = (amount: number): NewExpense => ({
  section: "expenses",
  group: "Home",
  name: "Nao existe",
  month: 3,
  date: "2026-03-01",
  amount,
});

const batch = (ids: string[], expenses: NewExpense[]): YearBatch => ({
  year: 2026,
  ids,
  expenses,
});

describe("checkBatch", () => {
  it("deixa passar todas quando todas cabem", async () => {
    const good = await realExpense(10);
    const { ready, rejected } = await checkBatch(bytes(), batch(["a", "b"], [good, good]));

    expect(ready.ids).toEqual(["a", "b"]);
    expect(ready.expenses).toHaveLength(2);
    expect(rejected).toEqual([]);
  });

  it("tira so a que nao cabe, e as outras seguem", async () => {
    // A categoria foi renomeada na folha depois de o gasto entrar na fila.
    // Antes, isto prendia o ano inteiro.
    const good = await realExpense(10);
    const { ready, rejected } = await checkBatch(
      bytes(),
      batch(["a", "b", "c"], [good, ghost(5), good])
    );

    expect(ready.ids).toEqual(["a", "c"]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].id).toBe("b");
    expect(rejected[0].reason).toContain("Nao existe");
    expect(rejected[0].reason).toContain("2026");
  });

  it("mantem a ordem de chegada nas que ficam", async () => {
    // A ordem e a formula que fica na celula.
    const { ready } = await checkBatch(
      bytes(),
      batch(
        ["a", "b", "c", "d"],
        [await realExpense(1), ghost(2), await realExpense(3), await realExpense(4)]
      )
    );

    expect(ready.expenses.map((e) => e.amount)).toEqual([1, 3, 4]);
    expect(ready.ids).toEqual(["a", "c", "d"]);
  });

  it("todas rejeitadas da um lote pronto vazio", async () => {
    // O route usa isto para nem reescrever o ficheiro.
    const { ready, rejected } = await checkBatch(
      bytes(),
      batch(["a", "b"], [ghost(1), ghost(2)])
    );

    expect(ready.ids).toEqual([]);
    expect(ready.expenses).toEqual([]);
    expect(ready.year).toBe(2026);
    expect(rejected.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("um ficheiro que nao e um xlsx falha o lote, nao cada entrada", async () => {
    // Um defeito do ficheiro nao e um defeito da entrada. Transforma-lo em N
    // rejeitadas levava o utilizador a descartar gastos bons.
    const garbage = new TextEncoder().encode("isto nao e um zip");
    await expect(
      checkBatch(garbage, batch(["a"], [await realExpense(1)]))
    ).rejects.toThrow();
  });

  it("uma folha sem cabecalho falha o lote, nao cada entrada", async () => {
    // O caso que o ficheiro-lixo acima nao apanha: aqui o locateCells lanca
    // mesmo um SheetTargetError, so que sem `missing`. Se o checkBatch
    // rejeitasse qualquer SheetTargetError, cada gasto bom ganhava um botao
    // Discard por um defeito que e da folha.
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Budget").getCell("B2").value = "Sem cabecalho de meses";
    const noHeader = new Uint8Array(await wb.xlsx.writeBuffer());

    const err = await checkBatch(noHeader, batch(["a", "b"], [ghost(1), ghost(2)])).catch(
      (e: unknown) => e
    );
    expect(err).toBeInstanceOf(SheetTargetError);
    expect((err as SheetTargetError).missing).toBeUndefined();
  });

  it("um lote vazio da um lote vazio", async () => {
    const { ready, rejected } = await checkBatch(bytes(), batch([], []));
    expect(ready.ids).toEqual([]);
    expect(rejected).toEqual([]);
  });
});

describe("checkBatch num livro com a tabela Transactions", () => {
  const typed = (amount: number): NewExpense => ({
    section: "income",
    group: "",
    name: "Other Income",
    month: 11,
    date: "2026-11-15",
    amount,
  });
  const groceries = (amount: number): NewExpense => ({
    section: "expenses",
    group: "Daily Living",
    name: "Groceries",
    month: 12,
    date: "2026-12-12",
    amount,
  });

  it("rejeita a entrada cuja celula foi escrita a mao, e deixa as outras", async () => {
    // A linha ia para a tabela e o SUMIFS nunca a via: o gasto ficava contado
    // na tabela e fora da grelha.
    const file = await buildTransactionsBook({ typedCells: { M41: 450 } });
    const { ready, rejected } = await checkBatch(
      file,
      batch(["a", "b", "c"], [groceries(1), typed(2), groceries(3)])
    );

    expect(ready.ids).toEqual(["a", "c"]);
    expect(rejected).toEqual([
      {
        id: "b",
        reason: "the 2026 sheet has a typed value in M41 (Other Income, NOV); move it to Transactions",
      },
    ]);
  });

  it("sem celulas a mao, passam todas", async () => {
    const file = await buildTransactionsBook();
    const { ready, rejected } = await checkBatch(file, batch(["a", "b"], [groceries(1), typed(2)]));

    expect(ready.ids).toEqual(["a", "b"]);
    expect(rejected).toEqual([]);
  });

  it("num livro antigo, uma celula sem SUMIFS nao e rejeitada", async () => {
    // A celula do livro antigo e sempre um numero ou uma soma a mao: e ai que
    // o modo antigo escreve.
    const { rejected } = await checkBatch(bytes(), batch(["a"], [await realExpense(1)]));
    expect(rejected).toEqual([]);
  });
});

describe("typedValueReason", () => {
  it("diz a celula, a categoria e o mes", () => {
    expect(typedValueReason(2026, "M45", "Real Vida", "NOV")).toBe(
      "the 2026 sheet has a typed value in M45 (Real Vida, NOV); move it to Transactions"
    );
  });
});

describe("missingRowReason", () => {
  it("diz o grupo quando ha um", () => {
    expect(
      missingRowReason(2026, { section: "expenses", group: "Home", name: "Gas" })
    ).toBe('the 2026 sheet has no "Gas" row under expenses › Home');
  });

  it("so a seccao quando a categoria nao tem grupo", () => {
    expect(
      missingRowReason(2026, { section: "income", group: "", name: "Bonus" })
    ).toBe('the 2026 sheet has no "Bonus" row under income');
  });
});
