export type FlowSegments = {
  /** Fraccoes da barra, entre 0 e 1. Somam 1, ou 0 quando nao ha nada. */
  expenses: number;
  savings: number;
  leftOver: number;
  /** Saiu mais do que entrou: a barra deixa de ser "a receita partida em tres". */
  overspent: boolean;
};

/**
 * Parte a receita do mes em despesa, poupanca e sobra, para a barra do cartao
 * principal.
 *
 * Quando sai mais do que entra nao ha sobra para desenhar e um segmento de
 * comprimento negativo nao existe. Nesse caso a barra passa a repartir a
 * saida entre despesa e poupanca, e o `overspent` diz a quem desenha que a
 * leitura mudou.
 *
 * Valores negativos contam como zero: um reembolso pode deixar a despesa do
 * mes abaixo de zero (ver budget-metrics.ts), e isso e correcto nos totais mas
 * nao tem comprimento.
 */
export function flowSegments(
  income: number,
  expenses: number,
  savings: number
): FlowSegments {
  const inc = Math.max(0, income);
  const exp = Math.max(0, expenses);
  const sav = Math.max(0, savings);
  const out = exp + sav;

  if (inc === 0 && out === 0) {
    return { expenses: 0, savings: 0, leftOver: 0, overspent: false };
  }

  if (out > inc) {
    return { expenses: exp / out, savings: sav / out, leftOver: 0, overspent: true };
  }

  return {
    expenses: exp / inc,
    savings: sav / inc,
    leftOver: (inc - out) / inc,
    overspent: false,
  };
}
