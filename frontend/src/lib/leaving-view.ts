import type { HoldingTag } from "@/types/ideas";

export type LeavingView =
  | { state: "pending" }
  | { state: "ready" | "error"; leaving: ReadonlySet<string> };

/**
 * O que o Risk checks pode mostrar, dado o pedido das marcas. Um conjunto vazio
 * quer dizer "nada esta de saida", e isso so se sabe depois de elas chegarem:
 * ate la espera-se, e se falharem conta-se tudo mas diz-se que foi assim.
 */
export function leavingView(tags: HoldingTag[] | undefined, failed: boolean): LeavingView {
  // Primeiro os dados: uma releitura que falhe nao apaga o que ja se sabia.
  if (tags) {
    return { state: "ready", leaving: new Set(tags.filter((t) => t.leaving).map((t) => t.ticker)) };
  }
  return failed ? { state: "error", leaving: new Set() } : { state: "pending" };
}
