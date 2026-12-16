export type RemainingResponse = {
  /**
   * Doze posicoes, indice 0 = Janeiro. null no array = mes sem saldo na folha.
   * O campo inteiro a null = a folha nao tem a linha, ou nao foi possivel le-la.
   */
  months: (number | null)[] | null;
};
