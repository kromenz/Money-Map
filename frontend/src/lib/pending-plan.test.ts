import { describe, it, expect } from "vitest";
import { groupPendingByYear } from "./pending-plan";
import type { PendingExpense } from "@/types/expense";

const row = (over: Partial<PendingExpense>): PendingExpense => ({
  id: "1",
  year: 2026,
  month: 8,
  section: "expenses",
  group: "Home",
  name: "Groceries",
  amount: "12.50",
  note: null,
  date: null,
  ...over,
});

describe("groupPendingByYear", () => {
  it("junta os do mesmo ano num so lote", () => {
    const batches = groupPendingByYear([
      row({ id: "a", amount: "10.00" }),
      row({ id: "b", amount: "2.50" }),
    ]);

    expect(batches).toHaveLength(1);
    expect(batches[0].ids).toEqual(["a", "b"]);
    expect(batches[0].expenses.map((e) => e.amount)).toEqual([10, 2.5]);
  });

  it("separa anos diferentes", () => {
    const batches = groupPendingByYear([
      row({ id: "a", year: 2025 }),
      row({ id: "b", year: 2026 }),
    ]);

    expect(batches.map((b) => b.year)).toEqual([2025, 2026]);
  });

  it("devolve os anos por ordem crescente", () => {
    const batches = groupPendingByYear([
      row({ id: "a", year: 2026 }),
      row({ id: "b", year: 2024 }),
      row({ id: "c", year: 2025 }),
    ]);

    expect(batches.map((b) => b.year)).toEqual([2024, 2025, 2026]);
  });

  it("mantem a ordem de chegada dentro do ano", () => {
    // A ordem muda a formula que fica na celula. Nao muda o total, mas o
    // historico dentro da folha e para ser lido.
    const batches = groupPendingByYear([
      row({ id: "a", amount: "1.00" }),
      row({ id: "b", amount: "2.00" }),
      row({ id: "c", amount: "3.00" }),
    ]);

    expect(batches[0].expenses.map((e) => e.amount)).toEqual([1, 2, 3]);
  });

  it("converte o valor de string para numero", () => {
    const batches = groupPendingByYear([row({ amount: "0.05" })]);
    expect(batches[0].expenses[0].amount).toBe(0.05);
  });

  it("uma fila vazia da uma lista vazia", () => {
    expect(groupPendingByYear([])).toEqual([]);
  });
});

describe("groupPendingByYear, a etiqueta", () => {
  it("a etiqueta atravessa a fila ate ao applyExpenses", () => {
    // Sem isto, um gasto registado com o Excel aberto chegava a folha sem
    // nome -- a fila perdia em silencio o que o utilizador escreveu.
    const [batch] = groupPendingByYear([row({ note: "Continente" })]);
    expect(batch.expenses[0].note).toBe("Continente");
  });

  it("sem etiqueta na fila nao se inventa nenhuma", () => {
    const [batch] = groupPendingByYear([row({ note: null })]);
    expect(batch.expenses[0].note).toBeUndefined();
  });
});

describe("groupPendingByYear, a data", () => {
  it("a data da fila vai tal e qual para a linha da tabela", () => {
    const [batch] = groupPendingByYear([row({ month: 12, date: "2026-12-12" })]);
    expect(batch.expenses[0].date).toBe("2026-12-12");
  });

  it("uma entrada antiga sem data leva o dia 1 do seu mes", () => {
    // Em 2027 uma linha sem data nao conta: o mes sai vazio.
    const [batch] = groupPendingByYear([row({ year: 2026, month: 11, date: null })]);
    expect(batch.expenses[0].date).toBe("2026-11-01");
  });
});
