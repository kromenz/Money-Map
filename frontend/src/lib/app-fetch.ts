import { isDemoMode } from "@/demo/mode";
import { demoServer } from "@/demo/server";

function parseBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

/**
 * O `fetch` dos pedidos ao proprio servidor do Next (os caminhos /api/...).
 *
 * Todos passam por aqui e nao pelo fetch do browser para o modo de
 * demonstracao os poder responder sem tocar na folha nem na pasta do
 * orcamento. Um teste (demo/coverage.test.ts) recusa um `fetch(` solto nos
 * servicos.
 */
export async function appFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!isDemoMode()) return fetch(path, init);

  const url = new URL(path, "http://demo.invalid");
  const { status, data } = await demoServer().handle({
    method: init.method ?? "GET",
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    body: parseBody(init.body),
    signal: init.signal ?? undefined,
  });

  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}
