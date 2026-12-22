import type { Holding } from "@/types/t212";
import { GICS, type Diagnosis, type HoldingTag } from "@/types/ideas";
import { concentration, positionsOf, weightsBy } from "./portfolio-risk";

/**
 * O retrato da carteira que se quer manter: moedas, setores e concentracao sem
 * as posicoes marcadas como de saida. Os pesos sao sobre o valor de mercado das
 * que ficam; a parte de cada saida e sobre a carteira de hoje, com tudo.
 *
 * Sem nada que fique com valor, as listas vem vazias (tambem a dos setores em
 * falta): nao ha carteira de que dizer o que lhe falta.
 */
export function diagnose(holdings: Holding[], tags: HoldingTag[]): Diagnosis {
  const tagOf = new Map(tags.map((t) => [t.ticker, t]));
  const all = positionsOf(holdings);
  const today = all.reduce((acc, p) => acc + p.value, 0);

  const staying = all.filter((p) => !tagOf.get(p.ticker)?.leaving);
  const { market, largest, topThree, currencies } = concentration(staying);

  const sectors = weightsBy<Diagnosis["sectors"][number]["sector"]>(
    staying,
    market,
    (p) => tagOf.get(p.ticker)?.sector ?? "Unclassified"
  ).map(([sector, weight]) => ({ sector, weight }));
  const held = new Set(sectors.filter((s) => s.weight > 0).map((s) => s.sector));

  return {
    currencies,
    sectors,
    missingSectors: market > 0 ? GICS.filter((s) => !held.has(s)) : [],
    largest,
    topThree,
    leaving: all
      .filter((p) => tagOf.get(p.ticker)?.leaving)
      .map((p) => ({
        ticker: p.ticker,
        label: p.label,
        shareOfToday: today > 0 ? p.value / today : 0,
      })),
  };
}
