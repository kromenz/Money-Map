import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HoldingTag } from "@/types/ideas";
import type { Holding } from "@/types/t212";
import { POST } from "../../app/api/ideas/generate/route";
import { generateIdeas } from "./ideas-generate";
import { IdeasRunError, runClaude, type RunErrorCode } from "./ideas-runner";

// So o corredor e falso: o buildPrompt e o IdeasRunError sao os verdadeiros.
vi.mock("./ideas-runner", async (original) => ({
  ...(await original<typeof import("./ideas-runner")>()),
  runClaude: vi.fn(),
}));

const run = vi.mocked(runClaude);

const holding = (ticker: string, name: string, currency: string, value: string): Holding => ({
  ticker, name, currency, isin: `ISIN-${name}`, currentValue: value,
  quantity: "7.1234", averagePricePaid: "41.11", currentPrice: "43.33", totalCost: "287.77",
  unrealizedPl: "19.99", fxImpact: "3.21",
});

const holdings = [
  holding("TTWO_US_EQ", "Take-Two", "USD", "600"),
  holding("MSFT_US_EQ", "Microsoft", "USD", "300"),
  holding("ASMLa_EQ", "ASML", "EUR", "100"),
];

const tags: HoldingTag[] = [
  { ticker: "TTWO_US_EQ", sector: null, sectorAuto: false, leaving: true },
  { ticker: "MSFT_US_EQ", sector: "Information Technology", sectorAuto: true, leaving: false },
];

const idea = (kind: string, ticker: string, suggestedAmount: number) => ({
  kind, title: `${kind} ${ticker}`,
  instrument: { name: ticker, ticker, isin: null },
  why: "porque", analysts: null, risks: ["risco"], suggestedAmount,
  facts: [{ text: "facto", sourceUrl: "https://example.com/a", sourceTitle: "fonte" }],
});

const answer = {
  ideas: [idea("add", "TTWO", 100), idea("add", "MSFT", 600), idea("new-etf", "VWCE", 400)],
  sectors: [
    { ticker: "ASML", sector: "Information Technology" },
    { ticker: "MSFT", sector: "Energy" },
    { ticker: "TTWO", sector: "Communication Services" },
  ],
};

const signal = () => new AbortController().signal;

beforeEach(() => {
  run.mockReset();
  run.mockResolvedValue(answer);
});

describe("generateIdeas", () => {
  const input = { amount: 500, holdings, tags };

  it.each([
    ["so com posicoes de saida", [holdings[0]]],
    ["vazia", []],
  ])("carteira %s da no-positions sem chamar o corredor", async (_name, only) => {
    const fake = vi.fn();
    await expect(
      generateIdeas({ ...input, holdings: only }, signal(), { runClaude: fake })
    ).rejects.toMatchObject({ code: "no-positions" });
    expect(fake).not.toHaveBeenCalled();
  });

  it("pede com os pesos da carteira que fica e a parte de hoje das saidas, sem valores", async () => {
    const fake = vi.fn().mockResolvedValue(answer);
    const sig = signal();
    await generateIdeas(input, sig, { runClaude: fake });

    const [prompt, passed] = fake.mock.calls[0];
    expect(passed).toBe(sig);
    expect(prompt).toContain("- Microsoft (MSFT, ISIN ISIN-Microsoft, USD, sector: Information Technology): 75.0%");
    expect(prompt).toContain("- ASML (ASML, ISIN ISIN-ASML, EUR, sector: unclassified): 25.0%");
    expect(prompt).toContain("- Take-Two (TTWO, ISIN ISIN-Take-Two, USD, sector: unclassified): 60.0%");
    expect(prompt.indexOf("- Take-Two")).toBeGreaterThan(prompt.indexOf("Leaving ("));
    expect(prompt).toContain("500 EUR");
    for (const secret of ["600", "300", "1000", "7.1234", "41.11", "43.33", "287.77", "19.99", "3.21"]) {
      expect(prompt).not.toContain(secret);
    }
  });

  it("passa a resposta pelo parseIdeas com as saidas e as por classificar", async () => {
    const out = await generateIdeas(input, signal(), {
      runClaude: vi.fn().mockResolvedValue(answer),
    });
    // O reforco da posicao de saida cai; 600 + 400 encolhem para caber em 500.
    expect(out.ideas.map((i) => [i.title, i.suggestedAmount])).toEqual([
      ["add MSFT", 300], ["new-etf VWCE", 200],
    ]);
    expect(out.sectors).toEqual([{ ticker: "ASMLa_EQ", sector: "Information Technology" }]);
  });

  it("uma resposta sem ideias utilizaveis da invalid-output", async () => {
    await expect(
      generateIdeas(input, signal(), { runClaude: vi.fn().mockResolvedValue({ ideas: [] }) })
    ).rejects.toMatchObject({ code: "invalid-output" });
  });
});

describe("POST /api/ideas/generate", () => {
  const overview = { configured: true, holdings };
  let api: Record<string, () => Response>;
  const fetchFake = vi.fn(async (url: string, _init?: RequestInit) => api[new URL(url).pathname]());
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  beforeEach(() => {
    api = {
      "/t212/overview": () => Response.json(overview),
      "/ideas/tags": () => Response.json({ tags }),
    };
    fetchFake.mockClear();
    logged.mockClear();
    vi.stubGlobal("fetch", fetchFake);
  });
  afterEach(() => vi.unstubAllGlobals());

  const request = (
    body: string = JSON.stringify({ amount: 500 }),
    origin: string | null = "http://localhost:3000",
    sig?: AbortSignal
  ) =>
    new Request("http://localhost:3000/api/ideas/generate", {
      method: "POST",
      headers: { cookie: "access_token=abc", ...(origin === null ? {} : { origin }) },
      body,
      signal: sig,
    });

  async function reply(req = request()) {
    const res = await POST(req);
    return [res.status, await res.json()];
  }

  it("responde as ideias, com o cookie do pedido para a API e o signal para o corredor", async () => {
    const req = request();
    const [status, body] = await reply(req);
    expect(status).toBe(200);
    expect(body.ideas).toHaveLength(2);
    expect(body.sectors).toEqual([{ ticker: "ASMLa_EQ", sector: "Information Technology" }]);
    expect(fetchFake.mock.calls.map(([, init]) => init?.headers)).toEqual([
      { cookie: "access_token=abc" }, { cookie: "access_token=abc" },
    ]);
    expect(run.mock.calls[0][1]).toBe(req.signal);
  });

  it.each([null, "null", "https://evil.example", "http://localhost:5000"])(
    "recusa a origem %s sem tocar na API",
    async (origin) => {
      const res = await POST(request(undefined, origin));
      expect(res.status).toBe(403);
      expect(fetchFake).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
    }
  );

  it.each([
    "isto nao e JSON", "null", "{}", '{"amount":"500"}', '{"amount":0.99}',
    '{"amount":1000001}', '{"amount":1e999}',
  ])("da 400 ao corpo %s", async (body) => {
    expect((await POST(request(body))).status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it.each([1, 1_000_000])("aceita o valor %i", async (amount) => {
    expect((await POST(request(JSON.stringify({ amount })))).status).toBe(200);
  });

  it.each(["/t212/overview", "/ideas/tags"])("da 401 quando %s recusa a sessao", async (route) => {
    api[route] = () => Response.json({ error: "No token" }, { status: 401 });
    expect((await POST(request())).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    ["responde com erro", () => Response.json({ error: "detalhe interno" }, { status: 500 })],
    ["nao responde", (): Response => { throw new TypeError("fetch failed"); }],
  ])("da 502 failed quando a API %s", async (_name, broken) => {
    api["/t212/overview"] = broken;
    expect(await reply()).toEqual([502, { code: "failed" }]);
  });

  it("da 422 sem a Trading 212 configurada, mesmo com posicoes guardadas", async () => {
    api["/t212/overview"] = () => Response.json({ configured: false, holdings });
    expect(await reply()).toEqual([422, { code: "no-positions" }]);
    expect(run).not.toHaveBeenCalled();
  });

  it("da 422 quando nao fica nenhuma posicao", async () => {
    api["/t212/overview"] = () => Response.json({ configured: true, holdings: [holdings[0]] });
    expect(await reply()).toEqual([422, { code: "no-positions" }]);
  });

  it.each<[RunErrorCode, number]>([
    ["busy", 409], ["not-installed", 502], ["not-logged-in", 502], ["timeout", 502], ["failed", 502],
  ])("o erro %s do corredor da %i", async (code, status) => {
    run.mockRejectedValue(new IdeasRunError(code, "detalhe interno"));
    expect(await reply()).toEqual([status, { code }]);
  });

  it("da 502 invalid-output a uma resposta inutil", async () => {
    run.mockResolvedValue({ ideas: [] });
    expect(await reply()).toEqual([502, { code: "invalid-output" }]);
  });

  it("um erro inesperado da 502 failed, sem a mensagem", async () => {
    run.mockRejectedValue(new Error("C:\\caminho\\secreto"));
    expect(await reply()).toEqual([502, { code: "failed" }]);
  });

  it("um pedido abortado acaba sem registar erro", async () => {
    const controller = new AbortController();
    run.mockImplementation(async () => {
      controller.abort();
      throw new IdeasRunError("failed", "Cancelled");
    });
    const res = await POST(request(undefined, undefined, controller.signal));
    expect(res.status).toBe(499);
    expect(logged).not.toHaveBeenCalled();
  });
});
