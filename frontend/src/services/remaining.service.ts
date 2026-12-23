import { appFetch } from "../lib/app-fetch";
import type { RemainingResponse } from "../types/remaining";

/**
 * Chama o route handler do proprio Next, nao a API -- e este lado que tem a
 * folha. Pelo mesmo motivo do folder-scan.service, nao usa o cliente axios.
 */
export async function fetchRemaining(year: number): Promise<RemainingResponse> {
  const res = await appFetch(`/api/budget/remaining?year=${year}`);
  if (!res.ok) throw new Error(`Remaining balance failed (${res.status})`);
  return (await res.json()) as RemainingResponse;
}
