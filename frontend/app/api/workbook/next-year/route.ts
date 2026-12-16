import { NextResponse } from "next/server";
import { readdir, writeFile } from "node:fs/promises";
import { buildNextYearWorkbook, localIsoDate, NotTransactionsFormatError } from "@/lib/new-year";
import { budgetFolder, readYear, sheetPath, withFolderLock } from "@/server/budget-file";
import type { NextYearResponse } from "@/types/workbook";

// Le e escreve no disco, por isso nao pode correr no runtime edge.
export const runtime = "nodejs";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:5000";

function fail(reason: string, status: number) {
  return NextResponse.json({ status: "error", reason } satisfies NextYearResponse, { status });
}

/** Os anos com livro na pasta, pelo nome do ficheiro (`<ano>.xlsx`, como o sheetPath). */
async function yearsInFolder(folder: string): Promise<number[]> {
  const names = await readdir(folder);
  return names
    .map((n) => /^(\d{4})\.xlsx$/i.exec(n))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]));
}

/**
 * Cria o livro de `year` a partir do livro do ano anterior, ou, se esse nao
 * esta no formato Transactions, do mais recente que esteja.
 *
 * Nunca escreve por cima: se o ficheiro ja existe, recusa, e a escrita e com a
 * flag `wx` para o caso de ele aparecer entre a verificacao e a escrita. Nao
 * importa o ficheiro: a pasta vigiada importa-o como a qualquer outro.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { year?: unknown } | null;
  const year = body ? Number(body.year) : NaN;
  if (!Number.isInteger(year) || year < 1901 || year > 9999) {
    return fail("that year is not valid", 400);
  }

  // Le e escreve a folha do utilizador: sem sessao valida na API nao se faz
  // nada. O pedido e o mais barato que a API autentica.
  const cookie = request.headers.get("cookie") ?? "";
  try {
    const who = await fetch(`${API_BASE}/budget/years`, { headers: { cookie } });
    if (!who.ok) return fail("your session expired", 401);
  } catch {
    return fail("the API could not be reached", 502);
  }

  const folder = budgetFolder();
  if (!folder) return fail("workbooks can only be created when a budget folder is configured", 400);

  return withFolderLock(async () => {
    let years: number[];
    try {
      years = await yearsInFolder(folder);
    } catch {
      // O erro do fs traz o caminho absoluto: nao pode chegar ao browser.
      return fail("the budget folder could not be read", 500);
    }
    if (years.includes(year)) return fail(`the ${year} workbook already exists`, 409);

    // O ano anterior primeiro; depois os outros, do mais recente para tras.
    const candidates = years.filter((y) => y < year).sort((a, b) => b - a);

    let built: ReturnType<typeof buildNextYearWorkbook> | null = null;
    for (const source of candidates) {
      try {
        built = buildNextYearWorkbook(await readYear(folder, source));
        break;
      } catch (err) {
        // Um livro no formato antigo, ou ilegivel, nao serve de origem: tenta-se
        // o seguinte. So o formato e esperado; o resto fica no log.
        if (!(err instanceof NotTransactionsFormatError)) {
          console.warn(`[next-year] ${source}.xlsx could not be used as a source`, err);
        }
      }
    }
    if (built === null) return fail("No workbook in the Transactions format to start from", 422);

    try {
      await writeFile(sheetPath(folder, year), built.bytes, { flag: "wx" });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") {
        return fail(`the ${year} workbook already exists`, 409);
      }
      return fail(`the ${year} workbook could not be written`, 500);
    }

    return NextResponse.json({
      status: "created",
      year,
      januaryCarry: built.januaryCarry,
      carryDate: localIsoDate(),
    } satisfies NextYearResponse);
  });
}
