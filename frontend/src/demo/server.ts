import type { AddExpenseInput } from "@/types/expense";
import { DemoBudget } from "./budget";
import { DemoIdeas, demoIdeas } from "./ideas";
import { DemoPortfolio } from "./portfolio";

export type DemoRequest = {
  method: string;
  /** So o caminho, sem a origem nem a query: "/budget/grid". */
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
  signal?: AbortSignal;
};

export type DemoResponse = { status: number; data: unknown };

/**
 * Um pedido que o modo de demonstracao nao sabe responder.
 *
 * E um erro e nao um desvio para a rede de proposito: e esta a regra que
 * impede um dado verdadeiro de aparecer numa demonstracao. Uma pagina nova que
 * ninguem cobriu mostra uma falha, e nao os numeros de quem esta a mostrar.
 */
export class DemoUnhandledError extends Error {
  constructor(method: string, path: string) {
    super(`demo mode has no answer for ${method} ${path}`);
    this.name = "DemoUnhandledError";
  }
}

type Options = {
  now?: () => Date;
  /** Quanto os pedidos lentos esperam; os testes passam zero. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

function realSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const aborted = () => reject(new DOMException("The request was aborted", "AbortError"));
    if (signal?.aborted) return aborted();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      aborted();
    });
  });
}

const ok = (data: unknown): DemoResponse => ({ status: 200, data });
const refused = (status: number, error: string): DemoResponse => ({ status, data: { error } });
const NOT_IN_DEMO = "not available in demo mode";

const int = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};
const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/**
 * Responde, em memoria, aos pedidos que a app faria a API e ao seu proprio
 * servidor. O estado vive enquanto a pagina estiver aberta: recarregar repoe
 * os dados iniciais.
 */
export function createDemoServer({ now = () => new Date(), sleep = realSleep }: Options = {}) {
  const today = now();
  const budget = new DemoBudget(today);
  const portfolio = new DemoPortfolio(today);
  const ideas = new DemoIdeas(today, portfolio.overview().holdings);

  async function handle(req: DemoRequest): Promise<DemoResponse> {
    const method = req.method.toUpperCase();
    const route = `${method} ${req.path}`;
    const query = req.query ?? {};
    const body = (req.body ?? {}) as Record<string, unknown>;

    switch (route) {
      // --- Orcamento ---
      case "GET /budget/grid":
        return ok(budget.grid(int(query.year) ?? today.getFullYear()));
      case "GET /budget/years":
        return ok({ years: budget.years() });
      case "GET /budget/parcels":
        return ok(
          budget.monthParcels(
            int(query.year) ?? today.getFullYear(),
            int(query.month) ?? today.getMonth() + 1
          )
        );
      case "GET /budget/notes":
        return ok({ notes: budget.notes() });
      case "GET /api/budget/remaining":
        return ok(budget.remaining(int(query.year) ?? today.getFullYear()));
      case "POST /api/expense":
        return ok(budget.add(body as unknown as AddExpenseInput));

      // Nao ha folha nem pasta em demonstracao: nada para importar, varrer ou
      // descarregar. As respostas sao as de uma instalacao sem nada pendente.
      case "POST /budget/import":
      case "POST /budget/preview":
        return refused(400, NOT_IN_DEMO);
      case "POST /budget/pending/clear":
        return ok({ cleared: 0 });
      case "POST /api/expense/flush":
        return ok({ applied: 0, stillPending: 0, failures: [], rejected: [] });
      case "POST /api/folder-scan":
        return ok({ status: "not-configured" });
      case "POST /api/bridge/flush":
        return ok({ written: 0, skipped: 0, failures: [] });
      case "POST /api/workbook/next-year":
        return ok({ status: "error", reason: NOT_IN_DEMO });
      // 503 e o "nao configurada" da caixa do telemovel.
      case "POST /inbox/sync":
        return refused(503, NOT_IN_DEMO);

      // --- Corretora ---
      case "GET /t212/overview":
        return ok(portfolio.overview());
      case "GET /t212/chart":
        return ok({ points: portfolio.chart() });
      case "GET /t212/dividends":
        return ok(portfolio.dividends(int(query.year)));
      case "GET /t212/orders":
        return ok(
          portfolio.orders({
            ticker: text(query.ticker),
            side: text(query.side),
            limit: int(query.limit),
            offset: int(query.offset),
          })
        );
      case "GET /t212/cashflows":
        return ok(portfolio.cashFlows({ limit: int(query.limit), offset: int(query.offset) }));
      case "POST /t212/sync":
        await sleep(1200, req.signal);
        return ok(portfolio.sync(now()));

      // --- Ideias ---
      case "GET /ideas/tags":
        return ok({ tags: ideas.tags() });
      case "POST /ideas/tags/auto":
        return ok({ tags: ideas.autoFill(Array.isArray(body.sectors) ? body.sectors : []) });
      case "GET /ideas/reports":
        return ok({ reports: ideas.summaries() });
      case "POST /ideas/reports":
        return ok(ideas.saveReport(body as Parameters<DemoIdeas["saveReport"]>[0], now()));
      // Nao chama o Claude: espera um pouco, para se ver o estado "a gerar", e
      // devolve o relatorio de exemplo repartido pelo montante pedido.
      case "POST /api/ideas/generate": {
        const amount = int(body.amount);
        if (amount === undefined || amount < 1) return refused(400, "invalid amount");
        await sleep(3500, req.signal);
        return ok({ ideas: demoIdeas(amount), sectors: [] });
      }
      case "POST /api/ideas/classify":
        return ok({ sectors: [] });
    }

    const tag = /^\/ideas\/tags\/([^/]+)$/.exec(req.path);
    if (tag && method === "PUT") {
      const saved = ideas.saveTag(decodeURIComponent(tag[1]), body);
      return saved ? ok(saved) : refused(404, "no such position");
    }

    const report = /^\/ideas\/reports\/([^/]+)$/.exec(req.path);
    if (report && method === "GET") {
      const found = ideas.report(decodeURIComponent(report[1]));
      return found ? ok(found) : refused(404, "no such report");
    }

    throw new DemoUnhandledError(method, req.path);
  }

  return { handle };
}

let shared: ReturnType<typeof createDemoServer> | null = null;

/** O servidor desta pagina: um so, para as paginas partilharem o mesmo estado. */
export function demoServer() {
  shared ??= createDemoServer();
  return shared;
}
