import type { DepositedPoint } from "./t212.deposited";
import type { InvestedPoint } from "./t212.invested";

export type ChartPoint = {
  date: string;
  invested: string | null;
  deposited: string | null;
  marketValue: string | null;
  totalValue: string | null;
};

/**
 * O investido e o depositado sao funcoes em degrau -- so mudam quando ha
 * execucao ou movimento de dinheiro -- e os valores medidos (mercado e total da
 * conta) so existem nos dias em que a app correu.
 *
 * O que se arrasta sao os degraus; os valores medidos nunca se arrastam.
 * Arrastar o ultimo valor conhecido desenharia uma linha recta por cima de dias
 * que ninguem mediu, que e exactamente o defeito da folha de Excel.
 */
export function mergeChart(
  invested: InvestedPoint[],
  snapshots: { date: string; marketValue: string; totalValue: string }[],
  deposited: DepositedPoint[] = []
): ChartPoint[] {
  const investedBy = new Map(invested.map((p) => [p.date, p.invested]));
  const depositedBy = new Map(deposited.map((p) => [p.date, p.deposited]));
  const measuredBy = new Map(snapshots.map((s) => [s.date, s]));

  const dates = [
    ...new Set([...investedBy.keys(), ...depositedBy.keys(), ...measuredBy.keys()]),
  ].sort();

  let carriedInvested: string | null = null;
  let carriedDeposited: string | null = null;

  return dates.map((date) => {
    const ownInvested = investedBy.get(date);
    if (ownInvested !== undefined) carriedInvested = ownInvested;

    const ownDeposited = depositedBy.get(date);
    if (ownDeposited !== undefined) carriedDeposited = ownDeposited;

    const measured = measuredBy.get(date);

    return {
      date,
      invested: carriedInvested,
      deposited: carriedDeposited,
      marketValue: measured?.marketValue ?? null,
      totalValue: measured?.totalValue ?? null,
    };
  });
}
