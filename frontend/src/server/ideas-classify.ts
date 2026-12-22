// So do lado servidor. Classifica por setor as posicoes que ainda nao tem um,
// sem gerar ideias. Nao guarda nada: quem guarda e o browser.
import { IdeasOutputError, SECTORS_JSON_SCHEMA, parseSectors } from "@/lib/ideas-output";
import { tickerSymbol } from "@/lib/t212-metrics";
import type { HoldingTag, Sector } from "@/types/ideas";
import type { Holding } from "@/types/t212";
import { IdeasGenerateError } from "./ideas-generate";
import { buildClassifyPrompt, runClaude } from "./ideas-runner";

/** As posicoes sem setor, de saida ou nao: o setor e da acao, nao do plano. */
export function unclassified(holdings: Holding[], tags: HoldingTag[]): Holding[] {
  const sectorOf = new Map(tags.map((t) => [t.ticker, t.sector]));
  return holdings.filter((h) => !sectorOf.get(h.ticker));
}

export async function classifySectors(
  input: { holdings: Holding[]; tags: HoldingTag[] },
  signal: AbortSignal,
  deps: { runClaude: typeof runClaude } = { runClaude }
): Promise<{ sectors: { ticker: string; sector: Sector }[] }> {
  const missing = unclassified(input.holdings, input.tags);
  // Nada por classificar: nao se arranca processo nenhum.
  if (missing.length === 0) return { sectors: [] };

  // So sai do PC o nome, o simbolo e o ISIN.
  const prompt = buildClassifyPrompt(
    missing.map((h) => ({
      name: h.name || tickerSymbol(h.ticker),
      ticker: h.ticker,
      isin: h.isin,
    }))
  );
  const raw = await deps.runClaude(prompt, signal, undefined, SECTORS_JSON_SCHEMA);

  try {
    return { sectors: parseSectors(raw, new Set(missing.map((h) => h.ticker))) };
  } catch (err) {
    if (err instanceof IdeasOutputError) {
      throw new IdeasGenerateError("invalid-output", err.message);
    }
    throw err;
  }
}
