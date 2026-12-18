export type CashEvent = { date: string; type: string; amount: string };

export type DepositedPoint = { date: string; deposited: string };

/**
 * O total depositado ate cada dia, liquido de levantamentos.
 *
 * So entram DEPOSIT e WITHDRAW. Os juros nao sao dinheiro que o utilizador pos
 * na conta -- sao ganho, e conta-los aqui escondia-os da comparacao com o valor
 * da conta. TRANSFER fica de fora porque o sinal nao diz se o dinheiro entrou
 * ou saiu da corretora.
 *
 * Soma-se em centimos: 27 depositos com decimais somados em virgula flutuante
 * ja deixam o total a um centimo do que a corretora mostra.
 */
export function depositedSeries(events: CashEvent[]): DepositedPoint[] {
  const sorted = events
    .filter((e) => e.type === "DEPOSIT" || e.type === "WITHDRAW")
    .sort((a, b) => a.date.localeCompare(b.date));

  const points: DepositedPoint[] = [];
  let cents = 0;

  for (const e of sorted) {
    const value = Math.round(Number(e.amount) * 100);
    // A T212 manda o levantamento ja negativo; o abs garante o sentido mesmo
    // que um dia o mande positivo.
    cents += e.type === "WITHDRAW" ? -Math.abs(value) : value;

    const deposited = (cents / 100).toFixed(2);
    const last = points[points.length - 1];
    // Um ponto por dia: dois movimentos no mesmo dia ficam no total final.
    if (last && last.date === e.date) last.deposited = deposited;
    else points.push({ date: e.date, deposited });
  }

  return points;
}
