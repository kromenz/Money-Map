/**
 * O valor que o utilizador escreveu no painel de registo.
 *
 * Negativo vale. Ha linhas da folha que sao descontos e nao entradas: a Social
 * Security e o IRS vivem em Income com valor negativo, e lancar la um desconto
 * e subtrair. A regra antiga era "maior que zero", e deixava o botao morto sem
 * dizer porque. So o zero se recusa: nao e lancamento nenhum, e ficava um "+0"
 * escrito na formula da folha para sempre.
 */
export type EntryAmount = {
  value: number;
  /** Pode ser enviado: um numero, diferente de zero, com duas casas no maximo. */
  valid: boolean;
  /**
   * Mais de duas casas decimais. A rota arredonda antes de escrever, mas
   * arredondar em silencio deixava o utilizador sem saber que o valor digitado
   * nao e o que vai ficar na folha. Recusa-se em vez de arredondar.
   */
  tooManyDecimals: boolean;
};

/**
 * Uma linha que desconta em vez de somar: os meses dela sao negativos.
 *
 * Sai dos valores que a folha ja tem e nao de uma lista de nomes -- a linha
 * chama-se "Social Security" num ano e "Seg. Social" noutro. Conta-se meses e
 * nao o total: um mes positivo lancado por engano nao muda o que a linha e, e
 * um reembolso num mes nao faz de uma despesa um desconto.
 *
 * Uma linha ainda sem valores (janeiro de um ano novo) nao se adivinha: ai o
 * valor fica como for escrito, e o menos tem de vir do utilizador.
 */
export function isDeductionRow(row: { months: string[] }): boolean {
  const values = row.months.map(Number);
  const negative = values.filter((v) => v < 0).length;
  const positive = values.filter((v) => v > 0).length;
  return negative > positive;
}

/**
 * O valor com o sinal que vai para a folha. Numa linha de desconto escreve-se
 * "154" e grava-se -154; quem ja escreveu o menos nao o ve trocado.
 */
export function signedEntryAmount(value: number, deduction: boolean): number {
  return deduction ? -Math.abs(value) : value;
}

export function readEntryAmount(text: string): EntryAmount {
  const normalized = text.replace(/\s+/g, "").replace(",", ".");
  // So digitos, com sinal e casas opcionais: o Number() sozinho aceitava
  // "1e3", "0x10" e "Infinity".
  const plain = /^-?\d+(\.\d+)?$/.test(normalized);
  const value = plain ? Number(normalized) : NaN;
  const tooManyDecimals = /\.\d{3,}$/.test(normalized);
  return {
    value,
    valid: plain && value !== 0 && !tooManyDecimals,
    tooManyDecimals,
  };
}
