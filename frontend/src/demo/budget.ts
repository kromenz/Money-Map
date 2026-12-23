import type { GridResponse, GridRow, YearWithData } from "@/types/budget";
import type { AddExpenseInput, AddExpenseResponse, Section } from "@/types/expense";
import type { NoteSuggestion } from "@/types/notes";
import type { MonthParcels } from "@/types/parcels";
import type { RemainingResponse } from "@/types/remaining";
import { cents, rand } from "./rand";

type Item = { note: string | null; amount: number; vary?: number };

type Category = {
  id: string;
  section: Section;
  group: string;
  name: string;
  items: Item[];
  /** Os meses (1 = Janeiro) em que acontece; sem isto, todos. */
  months?: number[];
  /** A probabilidade de acontecer num mes; sem isto, sempre. */
  chance?: number;
};

const cat = (
  section: Section,
  group: string,
  name: string,
  items: Item[],
  when: Pick<Category, "months" | "chance"> = {}
): Category => ({ id: `demo-${section}-${name}`, section, group, name, items, ...when });

// Um orcamento inventado de uma pessoa so. Nenhum valor vem de uma folha
// verdadeira.
const CATEGORIES: Category[] = [
  cat("income", "Income", "Salary", [{ note: null, amount: 2450 }]),
  cat("income", "Income", "Meal Allowance", [{ note: null, amount: 176 }]),
  cat("income", "Income", "Freelance", [{ note: "Website project", amount: 420, vary: 0.3 }], {
    chance: 0.3,
  }),

  cat("savings", "Savings", "Emergency Fund", [{ note: null, amount: 300 }]),
  cat("savings", "Savings", "Investments", [{ note: null, amount: 400 }]),

  cat("expenses", "Housing", "Rent", [{ note: null, amount: 780 }]),
  cat("expenses", "Housing", "Utilities", [
    { note: "Electricity", amount: 48, vary: 0.25 },
    { note: "Water", amount: 19, vary: 0.15 },
    { note: "Internet", amount: 29.99 },
  ]),
  cat("expenses", "Daily Living", "Groceries", [
    { note: "Weekly shop", amount: 72, vary: 0.2 },
    { note: "Weekly shop", amount: 68, vary: 0.2 },
    { note: "Weekly shop", amount: 75, vary: 0.2 },
    { note: "Weekly shop", amount: 70, vary: 0.2 },
    { note: "Market", amount: 24, vary: 0.3 },
  ]),
  cat("expenses", "Daily Living", "Dining Out", [
    { note: "Sushi", amount: 32, vary: 0.2 },
    { note: "Lunch", amount: 11.5, vary: 0.2 },
    { note: "Lunch", amount: 12.9, vary: 0.2 },
    { note: "Pizza night", amount: 24, vary: 0.2 },
  ]),
  cat("expenses", "Daily Living", "Clothing and Shoes", [
    { note: "Sneakers", amount: 79.9, vary: 0.2 },
  ], { chance: 0.4 }),
  cat("expenses", "Transportation", "Fuel", [
    { note: "Fuel", amount: 52, vary: 0.15 },
    { note: "Fuel", amount: 49, vary: 0.15 },
  ]),
  cat("expenses", "Transportation", "Public Transport", [{ note: "Monthly pass", amount: 40 }]),
  cat("expenses", "Transportation", "Car Insurance", [{ note: "Annual premium", amount: 418.6 }], {
    months: [3],
  }),
  cat("expenses", "Entertainment", "Subscriptions", [
    { note: "Netflix", amount: 13.99 },
    { note: "Spotify", amount: 10.99 },
    { note: "iCloud", amount: 2.99 },
  ]),
  cat("expenses", "Entertainment", "Games", [{ note: "New release", amount: 59.99, vary: 0.15 }], {
    chance: 0.35,
  }),
  cat("expenses", "Entertainment", "Travel", [
    { note: "Flights", amount: 210, vary: 0.2 },
    { note: "Hotel", amount: 340, vary: 0.2 },
  ], { months: [7, 8] }),
  cat("expenses", "Health", "Gym", [{ note: "Gym", amount: 35 }]),
  cat("expenses", "Health", "Pharmacy", [{ note: "Pharmacy", amount: 18, vary: 0.4 }], {
    chance: 0.6,
  }),
  cat("expenses", "Personal", "Haircut", [{ note: "Haircut", amount: 15 }], { chance: 0.7 }),
  cat("expenses", "Personal", "Gifts", [{ note: "Gifts", amount: 80, vary: 0.4 }], {
    months: [5, 12],
  }),
];

const SECTIONS: Section[] = ["expenses", "income", "savings"];
// Com quanto o primeiro Janeiro comeca, para o "Left to spend" nao partir de zero.
const OPENING = 420;

type Parcel = { amount: number; note: string | null };

/**
 * O orcamento de demonstracao: dois anos, o corrente ate ao mes de hoje.
 *
 * As parcelas sao a fonte de tudo -- a grelha, os totais, as etiquetas e o
 * saldo saem delas -- para um lancamento feito em demonstracao aparecer em
 * todas as paginas, como na app verdadeira.
 */
export class DemoBudget {
  private readonly parcels = new Map<string, Parcel[]>();
  private readonly thisYear: number;
  private readonly thisMonth: number;

  constructor(today: Date) {
    this.thisYear = today.getFullYear();
    this.thisMonth = today.getMonth() + 1;

    for (const year of this.yearList()) {
      const last = year === this.thisYear ? this.thisMonth : 12;
      for (let month = 1; month <= last; month++) {
        for (const c of CATEGORIES) this.seed(c, year, month);
      }
    }
  }

  private yearList(): number[] {
    return [this.thisYear - 1, this.thisYear];
  }

  private seed(c: Category, year: number, month: number) {
    if (c.months && !c.months.includes(month)) return;
    if (c.chance !== undefined && rand(`${c.id}|${year}|${month}`) >= c.chance) return;

    const rows = c.items.map((item, i) => {
      const swing = (rand(`${c.id}|${year}|${month}|${i}`) - 0.5) * 2 * (item.vary ?? 0);
      return { note: item.note, amount: cents(item.amount * (1 + swing)) };
    });
    this.parcels.set(`${year}|${month}|${c.id}`, rows);
  }

  private cell(year: number, month: number, id: string): Parcel[] {
    return this.parcels.get(`${year}|${month}|${id}`) ?? [];
  }

  private monthTotal(year: number, month: number, id: string): number {
    return cents(this.cell(year, month, id).reduce((sum, p) => sum + p.amount, 0));
  }

  years(): YearWithData[] {
    return this.yearList().map((year) => ({
      year,
      transactions: [...this.parcels.entries()]
        .filter(([key]) => key.startsWith(`${year}|`))
        .reduce((n, [, rows]) => n + rows.length, 0),
    }));
  }

  grid(year: number): GridResponse {
    const rows: GridRow[] = [...CATEGORIES]
      .sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section))
      .map((c) => {
        const months = Array.from({ length: 12 }, (_, i) => this.monthTotal(year, i + 1, c.id));
        return {
          categoryId: c.id,
          section: c.section,
          group: c.group,
          name: c.name,
          months: months.map((m) => m.toFixed(2)),
          total: cents(months.reduce((a, b) => a + b, 0)).toFixed(2),
        };
      });

    const sectionTotals = SECTIONS.map((section) => {
      const months = Array.from({ length: 12 }, (_, i) =>
        cents(
          rows
            .filter((r) => r.section === section)
            .reduce((sum, r) => sum + Number(r.months[i]), 0)
        )
      );
      return {
        section,
        months: months.map((m) => m.toFixed(2)),
        total: cents(months.reduce((a, b) => a + b, 0)).toFixed(2),
      };
    });

    return { year, rows, sectionTotals };
  }

  /** So as despesas, como a API: e o cartao "What was bought" que as pede. */
  monthParcels(year: number, month: number): MonthParcels {
    const categories = CATEGORIES.filter((c) => c.section === "expenses")
      .map((c) => ({ c, rows: this.cell(year, month, c.id) }))
      .filter(({ rows }) => rows.length > 0)
      .map(({ c, rows }) => ({
        categoryId: c.id,
        section: c.section,
        group: c.group,
        name: c.name,
        total: this.monthTotal(year, month, c.id).toFixed(2),
        parcels: rows.map((p, i) => ({ seq: i + 1, amount: p.amount.toFixed(2), note: p.note })),
      }));

    return { year, month, categories };
  }

  notes(): NoteSuggestion[] {
    const uses = new Map<string, number>();
    for (const rows of this.parcels.values()) {
      for (const p of rows) {
        const note = p.note?.trim();
        if (note) uses.set(note, (uses.get(note) ?? 0) + 1);
      }
    }
    return [...uses.entries()]
      .map(([note, n]) => ({ note, uses: n }))
      .sort((a, b) => b.uses - a.uses || a.note.localeCompare(b.note));
  }

  /** O saldo que passa de mes para mes; null nos meses que ainda nao chegaram. */
  remaining(year: number): RemainingResponse {
    if (!this.yearList().includes(year)) return { months: null };

    const net = (y: number, month: number) =>
      CATEGORIES.reduce((sum, c) => {
        const total = this.monthTotal(y, month, c.id);
        return sum + (c.section === "income" ? total : -total);
      }, 0);

    let carry = OPENING;
    for (const earlier of this.yearList().filter((y) => y < year)) {
      for (let month = 1; month <= 12; month++) carry += net(earlier, month);
    }

    const last = year === this.thisYear ? this.thisMonth : 12;
    const months = Array.from({ length: 12 }, (_, i) => {
      if (i + 1 > last) return null;
      carry += net(year, i + 1);
      return cents(carry);
    });
    return { months };
  }

  add(input: AddExpenseInput): AddExpenseResponse {
    const category = CATEGORIES.find(
      (c) => c.section === input.section && c.group === input.group && c.name === input.name
    );
    if (!category) return { status: "error", reason: "this category is not in the demo budget" };
    if (!this.yearList().includes(input.year)) {
      return { status: "error", reason: `the demo budget has no ${input.year}` };
    }
    if (!(input.amount > 0) || !Number.isInteger(input.month) || input.month < 1 || input.month > 12) {
      return { status: "error", reason: "this entry is not valid" };
    }

    const key = `${input.year}|${input.month}|${category.id}`;
    const rows = this.parcels.get(key) ?? [];
    rows.push({ amount: cents(input.amount), note: input.note?.trim() || null });
    this.parcels.set(key, rows);
    return { status: "written", year: input.year };
  }
}
