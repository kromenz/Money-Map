/**
 * O mes vizinho do mes em foco, ou null quando nao ha para onde ir.
 *
 * Para em Janeiro e em Dezembro em vez de atravessar o ano: trocar de ano
 * repoe o mes no "ultimo com movimento", e uma seta que mudasse de ano a meio
 * deixava o utilizador num mes que ele nao escolheu.
 */
export function stepMonth(month: number | null, step: -1 | 1): number | null {
  if (month === null) return null;
  const next = month + step;
  return next < 0 || next > 11 ? null : next;
}
