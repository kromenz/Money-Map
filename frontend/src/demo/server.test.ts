import { describe, expect, it } from "vitest";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { yearMetrics } from "@/lib/budget-metrics";
import { diagnose } from "@/lib/portfolio-diagnosis";
import type { GridResponse } from "@/types/budget";
import type { HoldingTag, IdeaReport } from "@/types/ideas";
import type { MonthParcels } from "@/types/parcels";
import type { ChartPoint, Overview } from "@/types/t212";
import { demoAdapter } from "./axios-adapter";
import { goesToDemo } from "./mode";
import { DemoUnhandledError, createDemoServer } from "./server";

const NOW = new Date(2026, 5, 18, 10, 0, 0);
const server = () => createDemoServer({ now: () => NOW, sleep: async () => {} });
const get = async <T>(s: ReturnType<typeof server>, path: string, query = {}) =>
  (await s.handle({ method: "GET", path, query })).data as T;

describe("o servidor de demonstracao", () => {
  it("recusa com erro um pedido que nao conhece, em vez de o deixar seguir", async () => {
    await expect(server().handle({ method: "GET", path: "/budget/secret" })).rejects.toBeInstanceOf(
      DemoUnhandledError
    );
    await expect(server().handle({ method: "DELETE", path: "/budget/grid" })).rejects.toBeInstanceOf(
      DemoUnhandledError
    );
  });

  it("da sempre os mesmos dados para a mesma data", async () => {
    const a = await get<GridResponse>(server(), "/budget/grid", { year: 2026 });
    const b = await get<GridResponse>(server(), "/budget/grid", { year: 2026 });
    expect(a).toEqual(b);
  });

  it("tem dois anos, e o corrente so ate ao mes de hoje", async () => {
    const s = server();
    const { years } = await get<{ years: { year: number }[] }>(s, "/budget/years");
    expect(years.map((y) => y.year)).toEqual([2025, 2026]);

    const metrics = yearMetrics(await get<GridResponse>(s, "/budget/grid", { year: 2026 }));
    expect(metrics.lastActiveMonth).toBe(5);
    expect(yearMetrics(await get<GridResponse>(s, "/budget/grid", { year: 2025 })).lastActiveMonth).toBe(11);
    // Um orcamento que da para mostrar: ganha-se mais do que se gasta.
    expect(metrics.income).toBeGreaterThan(metrics.expenses + metrics.savings);
  });

  it("os totais das seccoes sao a soma das linhas", async () => {
    const grid = await get<GridResponse>(server(), "/budget/grid", { year: 2025 });
    for (const total of grid.sectionTotals) {
      const rows = grid.rows.filter((r) => r.section === total.section);
      total.months.forEach((value, i) => {
        const sum = rows.reduce((acc, r) => acc + Number(r.months[i]), 0);
        expect(Number(value)).toBeCloseTo(sum, 2);
      });
    }
  });

  it("as parcelas de um mes somam ao que a grelha mostra", async () => {
    const s = server();
    const grid = await get<GridResponse>(s, "/budget/grid", { year: 2026 });
    const parcels = await get<MonthParcels>(s, "/budget/parcels", { year: 2026, month: 3 });
    expect(parcels.categories.length).toBeGreaterThan(5);
    for (const c of parcels.categories) {
      const row = grid.rows.find((r) => r.categoryId === c.categoryId)!;
      expect(c.total).toBe(row.months[2]);
      expect(c.parcels.reduce((acc, p) => acc + Number(p.amount), 0)).toBeCloseTo(Number(c.total), 2);
    }
  });

  it("um lancamento aparece na grelha, nas parcelas e no saldo, e some com um servidor novo", async () => {
    const s = server();
    const remainingBefore = (await get<{ months: number[] }>(s, "/api/budget/remaining", { year: 2026 })).months[5];
    const before = await get<GridResponse>(s, "/budget/grid", { year: 2026 });
    const row = before.rows.find((r) => r.name === "Groceries")!;

    const added = await s.handle({
      method: "POST",
      path: "/api/expense",
      body: {
        year: 2026, month: 6, section: "expenses", group: row.group, name: row.name,
        amount: 12.5, note: "Bakery", date: "2026-06-18",
      },
    });
    expect(added.data).toEqual({ status: "written", year: 2026 });

    const after = await get<GridResponse>(s, "/budget/grid", { year: 2026 });
    const changed = after.rows.find((r) => r.name === "Groceries")!;
    expect(Number(changed.months[5])).toBeCloseTo(Number(row.months[5]) + 12.5, 2);

    const parcels = await get<MonthParcels>(s, "/budget/parcels", { year: 2026, month: 6 });
    expect(parcels.categories.find((c) => c.name === "Groceries")!.parcels.at(-1)).toMatchObject({
      amount: "12.50",
      note: "Bakery",
    });
    const remainingAfter = (await get<{ months: number[] }>(s, "/api/budget/remaining", { year: 2026 })).months[5];
    expect(remainingAfter).toBeCloseTo(remainingBefore - 12.5, 2);
    expect((await get<{ notes: { note: string }[] }>(s, "/budget/notes")).notes.map((n) => n.note)).toContain("Bakery");

    expect(await get<GridResponse>(server(), "/budget/grid", { year: 2026 })).toEqual(before);
  });

  it("recusa um lancamento numa categoria que nao existe", async () => {
    const res = await server().handle({
      method: "POST",
      path: "/api/expense",
      body: { year: 2026, month: 6, section: "expenses", group: "X", name: "Y", amount: 5, date: "2026-06-18" },
    });
    expect(res.data).toMatchObject({ status: "error" });
  });

  it("o saldo so existe nos meses que ja chegaram", async () => {
    const { months } = await get<{ months: (number | null)[] }>(server(), "/api/budget/remaining", { year: 2026 });
    expect(months.slice(0, 6).every((m) => typeof m === "number")).toBe(true);
    expect(months.slice(6)).toEqual([null, null, null, null, null, null]);
  });

  it("a carteira bate certo: o retrato e a soma das posicoes e o grafico acaba nele", async () => {
    const s = server();
    const overview = await get<Overview>(s, "/t212/overview");
    expect(overview.configured).toBe(true);
    const sum = (pick: (h: Overview["holdings"][number]) => string) =>
      overview.holdings.reduce((acc, h) => acc + Number(pick(h)), 0);
    expect(Number(overview.snapshot!.marketValue)).toBeCloseTo(sum((h) => h.currentValue), 2);
    expect(Number(overview.snapshot!.invested)).toBeCloseTo(sum((h) => h.totalCost), 2);
    expect(Number(overview.snapshot!.totalValue)).toBeCloseTo(
      Number(overview.snapshot!.marketValue) + Number(overview.snapshot!.cash), 2
    );

    const { points } = await get<{ points: ChartPoint[] }>(s, "/t212/chart");
    expect(points).toHaveLength(365);
    expect(points.at(-1)).toMatchObject({
      date: "2026-06-18",
      marketValue: overview.snapshot!.marketValue,
      invested: overview.snapshot!.invested,
    });
  });

  it("as posicoes tem todas setor e a carteira cobre os onze setores", async () => {
    const s = server();
    const overview = await get<Overview>(s, "/t212/overview");
    const { tags } = await get<{ tags: HoldingTag[] }>(s, "/ideas/tags");
    expect(tags.map((t) => t.ticker).sort()).toEqual(overview.holdings.map((h) => h.ticker).sort());
    expect(tags.every((t) => t.sector !== null)).toBe(true);
    expect(diagnose(overview.holdings, tags).missingSectors).toEqual([]);
  });

  it("pagina e filtra as ordens, e nao mostra nada com data no futuro", async () => {
    const s = server();
    const all = await get<{ items: { filledAt: string; side: string }[]; total: number }>(s, "/t212/orders");
    expect(all.items).toHaveLength(all.total);
    expect(all.items.every((o) => o.filledAt <= NOW.toISOString())).toBe(true);

    const page = await get<{ items: unknown[]; total: number }>(s, "/t212/orders", { limit: 10, offset: 10 });
    expect(page.items).toHaveLength(10);
    expect(page.total).toBe(all.total);

    const sells = await get<{ items: { side: string }[]; total: number }>(s, "/t212/orders", { side: "SELL" });
    expect(sells.total).toBe(1);

    const dividends = await get<{ items: { paidOn: string; amountInEuro: string }[]; totalInEuro: string }>(
      s, "/t212/dividends", { year: 2026 }
    );
    expect(dividends.items.length).toBeGreaterThan(0);
    expect(dividends.items.every((d) => d.paidOn.startsWith("2026") && d.paidOn <= "2026-06-18")).toBe(true);
    expect(Number(dividends.totalInEuro)).toBeCloseTo(
      dividends.items.reduce((acc, d) => acc + Number(d.amountInEuro), 0), 2
    );

    const cash = await get<{ items: { dateTime: string }[]; total: number }>(s, "/t212/cashflows", { limit: 15 });
    expect(cash.items.every((c) => c.dateTime <= NOW.toISOString())).toBe(true);
  });

  it("gerar ideias reparte o montante pedido e o relatorio fica no historico", async () => {
    const s = server();
    const generated = (await s.handle({ method: "POST", path: "/api/ideas/generate", body: { amount: 2500 } }))
      .data as { ideas: IdeaReport["ideas"]; sectors: unknown[] };
    expect(generated.ideas.reduce((acc, i) => acc + i.suggestedAmount, 0)).toBe(2500);
    expect(generated.sectors).toEqual([]);

    const overview = await get<Overview>(s, "/t212/overview");
    const { tags } = await get<{ tags: HoldingTag[] }>(s, "/ideas/tags");
    const saved = (await s.handle({
      method: "POST",
      path: "/ideas/reports",
      body: { amount: 2500, diagnosis: diagnose(overview.holdings, tags), ideas: generated.ideas },
    })).data as IdeaReport;

    const { reports } = await get<{ reports: { id: string; amount: string }[] }>(s, "/ideas/reports");
    expect(reports).toHaveLength(2);
    expect(reports[0]).toMatchObject({ id: saved.id, amount: "2500.00" });
    expect(await get<IdeaReport>(s, `/ideas/reports/${saved.id}`)).toEqual(saved);
    expect((await s.handle({ method: "GET", path: "/ideas/reports/nope" })).status).toBe(404);
  });

  it("recusa gerar com um montante invalido e pede so links http nas fontes", async () => {
    const s = server();
    expect((await s.handle({ method: "POST", path: "/api/ideas/generate", body: {} })).status).toBe(400);
    const { ideas } = (await s.handle({ method: "POST", path: "/api/ideas/generate", body: { amount: 1000 } }))
      .data as { ideas: IdeaReport["ideas"] };
    for (const idea of ideas) {
      expect(idea.analysts).toBeNull();
      for (const fact of idea.facts) expect(fact.sourceUrl).toMatch(/^https:\/\//);
    }
  });

  it("mudar um setor a mao deixa de ser automatico, e o preenchimento nao o pisa", async () => {
    const s = server();
    const saved = (await s.handle({
      method: "PUT",
      path: "/ideas/tags/MSFT_US_EQ",
      body: { sector: "Financials", leaving: true },
    })).data as HoldingTag;
    expect(saved).toEqual({ ticker: "MSFT_US_EQ", sector: "Financials", sectorAuto: false, leaving: true });

    const { tags } = (await s.handle({
      method: "POST",
      path: "/ideas/tags/auto",
      body: { sectors: [{ ticker: "MSFT_US_EQ", sector: "Energy" }] },
    })).data as { tags: HoldingTag[] };
    expect(tags.find((t) => t.ticker === "MSFT_US_EQ")!.sector).toBe("Financials");
    expect((await s.handle({ method: "PUT", path: "/ideas/tags/NOPE", body: {} })).status).toBe(404);
  });

  it("a cadeia de arranque encontra uma instalacao sem pasta e sem nada pendente", async () => {
    const s = server();
    const post = async (path: string) => (await s.handle({ method: "POST", path })).data;
    expect(await post("/api/folder-scan")).toEqual({ status: "not-configured" });
    expect(await post("/api/expense/flush")).toEqual({ applied: 0, stillPending: 0, failures: [], rejected: [] });
    expect(await post("/api/bridge/flush")).toEqual({ written: 0, skipped: 0, failures: [] });
    expect((await s.handle({ method: "POST", path: "/inbox/sync" })).status).toBe(503);
  });
});

describe("o adaptador do axios", () => {
  const config = (over: Partial<InternalAxiosRequestConfig>) =>
    ({ headers: {}, ...over }) as InternalAxiosRequestConfig;

  it("responde com os dados de demonstracao e le o corpo em JSON", async () => {
    const adapter = demoAdapter(server());
    const grid = await adapter(config({ method: "get", url: "/budget/grid", params: { year: 2026 } }));
    expect(grid.status).toBe(200);
    expect((grid.data as GridResponse).year).toBe(2026);

    const tag = await adapter(
      config({ method: "put", url: "/ideas/tags/AAPL_US_EQ", data: JSON.stringify({ leaving: true }) })
    );
    expect((tag.data as HoldingTag).leaving).toBe(true);
  });

  it("um estado de erro chega como erro do axios, com a resposta", async () => {
    const adapter = demoAdapter(server());
    const failure = await adapter(config({ method: "post", url: "/inbox/sync" })).catch((e) => e);
    expect(failure).toBeInstanceOf(AxiosError);
    expect(failure.response.status).toBe(503);
  });

  it("respeita o validateStatus de quem chama", async () => {
    const adapter = demoAdapter(server());
    const res = await adapter(
      config({ method: "post", url: "/budget/import", validateStatus: (s) => s === 200 || s === 400 })
    );
    expect(res.status).toBe(400);
  });

  it("um pedido desconhecido falha, nao segue para a rede", async () => {
    const adapter = demoAdapter(server());
    await expect(adapter(config({ method: "get", url: "/users/me" }))).rejects.toBeInstanceOf(
      DemoUnhandledError
    );
  });
});

describe("goesToDemo", () => {
  it("com o modo desligado nada e desviado", () => {
    expect(goesToDemo("/budget/grid", false)).toBe(false);
  });

  it("com o modo ligado so a sessao continua a ir a API", () => {
    expect(goesToDemo("/budget/grid", true)).toBe(true);
    expect(goesToDemo("/t212/overview", true)).toBe(true);
    expect(goesToDemo(undefined, true)).toBe(true);
    expect(goesToDemo("/auth/refresh", true)).toBe(false);
    expect(goesToDemo("/auth/login", true)).toBe(false);
  });
});
