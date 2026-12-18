import type { ChartDatum } from "./t212-metrics";

export type ChartSummary = {
  /** O ultimo total da conta medido no periodo. */
  accountValue: number | null;
  /** Depositos menos levantamentos, ate ao fim do periodo. */
  deposited: number | null;
  /** Quanto a conta cresceu por si, sem contar o dinheiro que entrou ou saiu. */
  gain: number | null;
  /** O ganho sobre o dinheiro que esteve em jogo. */
  gainRate: number | null;
  /** O dia a partir do qual o ganho e medido; null quando e desde sempre. */
  since: string | null;
};

const EMPTY: ChartSummary = {
  accountValue: null,
  deposited: null,
  gain: null,
  gainRate: null,
  since: null,
};

/**
 * Os numeros do cabecalho do grafico, tirados dos pontos do periodo escolhido.
 *
 * O ganho desconta os depositos: depositar 2000 nao e ganhar 2000. Desde sempre
 * a conta comecou vazia, por isso o ganho e o total menos tudo o que la entrou.
 * Num periodo mais curto mede-se entre o primeiro e o ultimo dia MEDIDOS, que
 * podem nao ser as pontas do periodo -- a app so mede nos dias em que corre --
 * e por isso o `since` diz de quando e a conta.
 *
 * A granularidade e o dia: um deposito feito no dia da primeira medicao conta
 * como ja la estando, tenha a medicao sido antes ou depois dele.
 */
export function chartSummary(rows: ChartDatum[], allTime: boolean): ChartSummary {
  const measured = rows.filter((r) => r.totalValue !== null);
  const last = measured.at(-1);
  const deposited = rows.at(-1)?.deposited ?? null;

  if (!last) return { ...EMPTY, deposited };

  const accountValue = last.totalValue!;
  const base = { ...EMPTY, accountValue, deposited };

  if (last.deposited === null) return base;

  if (allTime) {
    const gain = accountValue - last.deposited;
    return {
      ...base,
      gain,
      gainRate: last.deposited > 0 ? gain / last.deposited : null,
    };
  }

  const first = measured[0];
  // Uma medicao sozinha nao tem com que se comparar.
  if (first === last || first.deposited === null) return base;

  const added = last.deposited - first.deposited;
  const gain = accountValue - first.totalValue! - added;
  const atStake = first.totalValue! + added;

  return {
    ...base,
    gain,
    gainRate: atStake > 0 ? gain / atStake : null,
    since: first.date,
  };
}

const SERIES = ["totalValue", "deposited", "marketValue", "invested"] as const;
export type SeriesKey = (typeof SERIES)[number];

/** O ultimo valor conhecido de cada serie no periodo, para a legenda. */
export function latestValues(rows: ChartDatum[]): Record<SeriesKey, number | null> {
  const out = { totalValue: null, deposited: null, marketValue: null, invested: null } as Record<
    SeriesKey,
    number | null
  >;

  for (const key of SERIES) {
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      const value = rows[i][key];
      if (value !== null) {
        out[key] = value;
        break;
      }
    }
  }

  return out;
}
