import { NextResponse } from "next/server";
import { generateIdeas, IdeasGenerateError } from "@/server/ideas-generate";
import { IdeasRunError } from "@/server/ideas-runner";
import type { HoldingTag } from "@/types/ideas";
import type { Overview } from "@/types/t212";

// Arranca um processo, por isso nao pode correr no runtime edge.
export const runtime = "nodejs";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:5000";

const fail = (status: number, code: string) => NextResponse.json({ code }, { status });

class Unauthenticated extends Error {}

async function read<T>(path: string, cookie: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { headers: { cookie } });
  if (res.status === 401) throw new Unauthenticated();
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json();
}

/**
 * Gera ideias de compra para a carteira do utilizador. Demora minutos e gasta
 * o plano de quem tem o login, por isso so aceita pedidos da propria pagina:
 * um POST sem a origem do frontend nao arranca nada.
 */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const amount: unknown = body?.amount;
  if (typeof amount !== "number" || !(amount >= 1 && amount <= 1_000_000)) {
    return NextResponse.json({ error: "invalid amount" }, { status: 400 });
  }

  const cookie = request.headers.get("cookie") ?? "";
  try {
    const [overview, { tags }] = await Promise.all([
      read<Overview>("/t212/overview", cookie),
      read<{ tags: HoldingTag[] }>("/ideas/tags", cookie),
    ]);
    if (!overview.configured) return fail(422, "no-positions");

    // O signal do pedido: fechar a pagina mata o processo.
    return NextResponse.json(
      await generateIdeas({ amount, holdings: overview.holdings, tags }, request.signal)
    );
  } catch (err) {
    // Abortado: ja ninguem esta a ouvir, e nao foi uma falha.
    if (request.signal.aborted) return new Response(null, { status: 499 });
    if (err instanceof Unauthenticated) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }
    if (err instanceof IdeasGenerateError && err.code === "no-positions") {
      return fail(422, err.code);
    }
    if (err instanceof IdeasRunError && err.code === "busy") return fail(409, err.code);

    // A mensagem fica no terminal; para o browser vai so o codigo.
    console.error("ideas/generate:", err);
    const known = err instanceof IdeasRunError || err instanceof IdeasGenerateError;
    return fail(502, known ? err.code : "failed");
  }
}
