import { appFetch } from "../lib/app-fetch";
import api from "../lib/api";
import type { Diagnosis, HoldingTag, Idea, IdeaReport, Sector } from "../types/ideas";

export type ReportSummary = Pick<IdeaReport, "id" | "createdAt" | "amount">;
export type SectorGuess = { ticker: string; sector: Sector };

/** A geracao falhou com um codigo que o ideaErrorMessage sabe traduzir. */
export class IdeasRequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function fetchTags(): Promise<HoldingTag[]> {
  const { data } = await api.get<{ tags: HoldingTag[] }>("/ideas/tags");
  return data.tags;
}

export async function saveTag(
  ticker: string,
  patch: { sector?: Sector | null; leaving?: boolean }
): Promise<HoldingTag> {
  const { data } = await api.put<HoldingTag>(`/ideas/tags/${encodeURIComponent(ticker)}`, patch);
  return data;
}

export async function autoFillSectors(sectors: SectorGuess[]): Promise<HoldingTag[]> {
  const { data } = await api.post<{ tags: HoldingTag[] }>("/ideas/tags/auto", { sectors });
  return data.tags;
}

export async function fetchReports(): Promise<ReportSummary[]> {
  const { data } = await api.get<{ reports: ReportSummary[] }>("/ideas/reports");
  return data.reports;
}

export async function fetchReport(id: string): Promise<IdeaReport> {
  const { data } = await api.get<IdeaReport>(`/ideas/reports/${encodeURIComponent(id)}`);
  return data;
}

export async function saveReport(body: {
  amount: number;
  diagnosis: Diagnosis;
  ideas: Idea[];
}): Promise<IdeaReport> {
  const { data } = await api.post<IdeaReport>("/ideas/reports", body);
  return data;
}

// Ao proprio frontend, por isso um URL relativo e nao o `api`, que aponta ao
// backend.
async function postToFrontend<T>(path: string, body: object, signal: AbortSignal): Promise<T> {
  const post = () =>
    appFetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  let res = await post();

  // O fetch nao passa pelo interceptor que renova a sessao. Um pedido pelo
  // `api` renova-a, e o 401 chega antes de o claude arrancar, por isso repetir
  // nao gasta nada.
  if (res.status === 401) {
    await fetchTags().catch(() => {
      throw new IdeasRequestError("unauthenticated");
    });
    res = await post();
  }

  if (res.ok) return res.json();
  if (res.status === 401) throw new IdeasRequestError("unauthenticated");
  if (res.status === 403) throw new IdeasRequestError("forbidden");
  const failure = await res.json().catch(() => null);
  throw new IdeasRequestError(typeof failure?.code === "string" ? failure.code : "failed");
}

export const generateIdeas = (amount: number, signal: AbortSignal) =>
  postToFrontend<{ ideas: Idea[]; sectors: SectorGuess[] }>(
    "/api/ideas/generate",
    { amount },
    signal
  );

/** Pede ao modelo o setor das posicoes que ainda nao tem um. Nao guarda. */
export const classifySectors = (signal: AbortSignal) =>
  postToFrontend<{ sectors: SectorGuess[] }>("/api/ideas/classify", {}, signal);
