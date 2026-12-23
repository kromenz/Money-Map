import { appFetch } from "../lib/app-fetch";
import type { NextYearResponse } from "../types/workbook";

/**
 * Pede ao route handler do proprio Next que crie o livro do ano. Nao usa o
 * cliente axios pela mesma razao do expense.service: isto nao vai a API.
 */
export async function createNextYearWorkbook(year: number): Promise<NextYearResponse> {
  const res = await appFetch("/api/workbook/next-year", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ year }),
  });
  try {
    return (await res.json()) as NextYearResponse;
  } catch {
    return { status: "error", reason: `could not create the workbook (${res.status})` };
  }
}
