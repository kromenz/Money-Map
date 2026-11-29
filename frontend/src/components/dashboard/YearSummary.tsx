"use client";

import { formatEur, formatPercent } from "@/lib/format";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import type { YearMetrics } from "@/lib/budget-metrics";

/**
 * Os numeros do ano, com um a mandar: o que se poupou. Os outros tres apoiam.
 *
 * Eram cinco em fila com o mesmo tamanho, e a mesma fila repetia-se no mes
 * logo abaixo -- lia-se duas vezes a mesma coisa sem saber qual era qual.
 * Em linha e nao em cartoes empilhados: as duas linhas tracejadas do
 * CashflowChart ja dizem as medias, e cartoes grandes a repetir totais ao lado
 * disso roubavam a largura de que o grafico precisa.
 *
 * O ano escreve-se aqui porque a etiqueta do numero principal precisa dele
 * para ser uma frase ("Saved in 2026"); o selector do cabecalho continua a ser
 * onde se troca.
 */
export function YearSummary({
  metrics,
  year,
  remaining,
}: {
  metrics: YearMetrics;
  year: number;
  /**
   * O saldo por gastar que a folha da ao ultimo mes com movimento, ou null
   * quando a folha nao tem a linha "Monthly remaining".
   */
  remaining: number | null;
}) {
  const hidden = useHiddenValues();

  const items: { label: string; value: string }[] = [
    { label: "In", value: formatEur(metrics.income, hidden) },
    { label: "Out", value: formatEur(metrics.expenses, hidden) },
    // Com saldo da folha mostra-se esse, e com outro nome: a soma do que
    // sobrou em cada mes nao e o dinheiro que ha por gastar -- a folha arrasta
    // o saldo com regras suas (ver sheet-remaining.ts).
    remaining !== null
      ? { label: "Left to spend", value: formatEur(remaining, hidden) }
      : { label: "Left over", value: formatEur(metrics.unallocated, hidden) },
  ];

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-muted-foreground">
          Saved in {year}
        </span>
        <span className="text-5xl font-bold tracking-tight tabular-nums">
          {formatEur(metrics.savings, hidden)}
        </span>
        {/* A taxa de poupanca fica de fora do tapume de proposito: e uma razao
            entre dois montantes, nao diz nenhum deles, e e o que resta para ler
            quando os euros estao escondidos. */}
        <span className="text-sm text-muted-foreground">
          {formatPercent(metrics.savingsRate)} of what came in
        </span>
      </div>

      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        {items.map((i) => (
          <div key={i.label} className="flex flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{i.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{i.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
