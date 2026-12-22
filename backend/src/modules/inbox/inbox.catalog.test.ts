import { describe, it, expect, vi } from "vitest";

vi.mock("../budget/budget.grid", () => ({
  loadYearCategories: vi.fn(async () => [
    {
      id: "c1",
      userId: "u1",
      archived: false,
      section: "expenses",
      group: "Casa",
      name: "Supermercado",
      sortOrder: 3,
    },
  ]),
}));
vi.mock("../budget/budget.notes.query", () => ({
  getNoteSuggestions: vi.fn(async () => [{ note: "Continente", uses: 41 }]),
}));

import { loadYearCategories } from "../budget/budget.grid";
import { buildCatalog } from "./inbox.catalog";

describe("buildCatalog", () => {
  it("junta as categorias activas e as notas, so com os campos do catalogo", async () => {
    const catalog = await buildCatalog("u1", () => new Date("2026-10-14T18:30:00.000Z"));

    expect(catalog).toEqual({
      categories: [{ section: "expenses", group: "Casa", name: "Supermercado", sortOrder: 3 }],
      notes: [{ note: "Continente", uses: 41 }],
      builtAt: "2026-10-14T18:30:00.000Z",
    });
  });

  it("pede as categorias deste utilizador para o ano em curso", async () => {
    await buildCatalog("u1", () => new Date("2026-10-14T18:30:00.000Z"));
    // As de outro ano sao as que a folha deste nao tem: oferece-las no
    // telemovel era criar gastos que o flush rejeita.
    expect(loadYearCategories).toHaveBeenLastCalledWith("u1", 2026);
  });
});
