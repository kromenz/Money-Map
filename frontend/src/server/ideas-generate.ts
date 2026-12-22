// So do lado servidor. Junta o diagnostico, o corredor do modelo e a validacao
// da resposta. Nao guarda nada: quem guarda e o browser.
import { IdeasOutputError, parseIdeas } from "@/lib/ideas-output";
import { diagnose } from "@/lib/portfolio-diagnosis";
import { positionsOf } from "@/lib/portfolio-risk";
import type { HoldingTag } from "@/types/ideas";
import type { Holding } from "@/types/t212";
import { buildPrompt, runClaude, type PromptPosition } from "./ideas-runner";

export class IdeasGenerateError extends Error {
  constructor(readonly code: "no-positions" | "invalid-output", message: string = code) {
    super(message);
    this.name = "IdeasGenerateError";
  }
}

export async function generateIdeas(
  input: { amount: number; holdings: Holding[]; tags: HoldingTag[] },
  signal: AbortSignal,
  deps: { runClaude: typeof runClaude } = { runClaude }
) {
  const { amount, holdings, tags } = input;
  const diagnosis = diagnose(holdings, tags);
  // Sem maior posicao nao fica nada com valor de que dar ideias.
  if (!diagnosis.largest) throw new IdeasGenerateError("no-positions");

  const tagOf = new Map(tags.map((t) => [t.ticker, t]));
  const isinOf = new Map(holdings.map((h) => [h.ticker, h.isin]));
  const shareOfToday = new Map(diagnosis.leaving.map((l) => [l.ticker, l.shareOfToday]));
  const all = positionsOf(holdings);
  const market = all
    .filter((p) => !shareOfToday.has(p.ticker))
    .reduce((sum, p) => sum + p.value, 0);

  // So passa o que pode sair do PC: nada de quantidades nem de valores.
  const positions: PromptPosition[] = all.map((p) => ({
    name: p.label,
    ticker: p.ticker,
    isin: isinOf.get(p.ticker) ?? "",
    currency: p.currency,
    sector: tagOf.get(p.ticker)?.sector ?? null,
    weight: shareOfToday.get(p.ticker) ?? p.value / market,
    leaving: shareOfToday.has(p.ticker),
  }));

  const raw = await deps.runClaude(buildPrompt({ amount, positions, diagnosis }), signal);

  try {
    return parseIdeas(raw, {
      amount,
      leaving: new Set(shareOfToday.keys()),
      untagged: new Set(
        positions.filter((p) => !p.leaving && p.sector === null).map((p) => p.ticker)
      ),
    });
  } catch (err) {
    if (err instanceof IdeasOutputError) {
      throw new IdeasGenerateError("invalid-output", err.message);
    }
    throw err;
  }
}
