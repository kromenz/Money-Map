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
