import { NextResponse } from "next/server";
import { readMonthlyRemaining } from "@/lib/sheet-remaining";
import { budgetFolder, readYear, withFolderLock } from "@/server/budget-file";
import type { RemainingResponse } from "@/types/remaining";

// Le o disco, por isso nao pode correr no runtime edge.
export const runtime = "nodejs";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:5000";

const NONE: RemainingResponse = { months: null };

/**
 * O saldo por gastar de cada mes, lido da linha "Monthly remaining" da folha
 * do ano pedido.
 *
 * Vive deste lado e nao na API porque a linha nao e importada -- nao e uma
 * categoria nem um total de seccao, e a base de dados nao tem onde a por. Quem
 * tem a folha e este lado, que ja a le e escreve para registar gastos.
 *
 * Tudo o que nao seja "li a linha" responde `months: null` com 200: sem pasta
 * configurada, sem folha para o ano, folha ilegivel. O cartao que usa isto
 * volta entao a conta do proprio mes, e uma falha aqui nunca pode derrubar a
 * pagina por causa de um numero que e um extra.
 */
export async function GET(request: Request) {
  const year = Number(new URL(request.url).searchParams.get("year"));
  if (!Number.isInteger(year)) {
    return NextResponse.json({ error: "year is required" }, { status: 400 });
  }

  // A folha e do utilizador e isto devolve saldos: sem sessao valida na API
  // nao se le nada. O pedido e o mais barato que a API autentica.
  const cookie = request.headers.get("cookie") ?? "";
  try {
    const who = await fetch(`${API_BASE}/budget/years`, { headers: { cookie } });
    if (!who.ok) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  } catch {
    return NextResponse.json(NONE);
  }

  const folder = budgetFolder();
  if (!folder) return NextResponse.json(NONE);

  try {
    // Pela mesma exclusao mutua da escrita: nunca ler a folha enquanto ela
    // esta a ser substituida.
    const months = await withFolderLock(async () =>
      readMonthlyRemaining(await readYear(folder, year))
    );
    return NextResponse.json({ months } satisfies RemainingResponse);
  } catch {
    return NextResponse.json(NONE);
  }
}
