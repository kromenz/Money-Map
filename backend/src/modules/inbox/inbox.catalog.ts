import { loadYearCategories } from "../budget/budget.grid";
import { getNoteSuggestions, type NoteSuggestion } from "../budget/budget.notes.query";

export type CatalogCategory = { section: string; group: string; name: string; sortOrder: number };

export type Catalog = {
  categories: CatalogCategory[];
  notes: NoteSuggestion[];
  builtAt: string;
};

/**
 * O que o telemovel precisa para registar sem rede: as categorias que a folha
 * tem e as notas mais usadas. Os mesmos dados que a barra do dashboard usa
 * (buildGrid e getNoteSuggestions), para os dois lados oferecerem o mesmo.
 */
export async function buildCatalog(
  userId: string,
  now: () => Date = () => new Date()
): Promise<Catalog> {
  const builtAt = now();
  // So as da folha do ano em curso, como a barra do dashboard: e nessa folha
  // que um gasto registado hoje vai parar, e uma categoria que so a folha de
  // outro ano tem era um gasto que o flush rejeitava.
  const [rows, notes] = await Promise.all([
    loadYearCategories(userId, builtAt.getFullYear()),
    getNoteSuggestions(userId),
  ]);

  const categories = rows.map(({ section, group, name, sortOrder }) => ({
    section,
    group,
    name,
    sortOrder,
  }));

  return { categories, notes, builtAt: builtAt.toISOString() };
}
