import { isActiveMonth, type MonthPoint } from "./budget-metrics";

export type StripBar = {
  month: number;
  /** Altura em px, entre 0 e o maxHeight pedido. */
  height: number;
  /** Gastou-se e poupou-se mais do que entrou. */
  negative: boolean;
  active: boolean;
};

/** Um mes activo nunca desaparece da faixa, mesmo quando fechou a zero. */
const MIN_ACTIVE = 2;

/**
 * As doze barras da faixa dos meses: a altura e o que sobrou em cada mes, a
 * escala do mes em que mais sobrou (ou mais faltou).
 *
 * A altura e sempre positiva e o sinal vai a parte, em `negative`: uma barra
 * que crescesse para baixo obrigava a faixa a reservar o dobro da altura para
 * um caso raro, e quem desenha distingue-o melhor pela cor.
 */
export function monthStrip(months: MonthPoint[], maxHeight: number): StripBar[] {
  const widest = Math.max(0, ...months.map((m) => Math.abs(m.unallocated)));

  return months.map((m) => {
    const active = isActiveMonth(m);
    if (!active) return { month: m.month, height: 0, negative: false, active };

    const scaled =
      widest === 0 ? 0 : Math.round((Math.abs(m.unallocated) / widest) * maxHeight);
    return {
      month: m.month,
      height: Math.max(MIN_ACTIVE, scaled),
      negative: m.unallocated < 0,
      active,
    };
  });
}
