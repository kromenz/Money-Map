"use client";

import { formatEur } from "@/lib/format";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import type { Snapshot } from "@/types/t212";

/**
 * A mesma forma do YearSummary da pagina do ano: numeros em linha, sem cartoes. A
 * pagina e para ser lida de uma vez, e cartoes empilhados empurravam o grafico
 * para baixo da dobra.
 */
export function PortfolioSummary({ snapshot }: { snapshot: Snapshot | null }) {
  const hidden = useHiddenValues();

  if (!snapshot) {
    return (
      <p className="text-sm text-muted-foreground">
        There is no portfolio snapshot yet. Sync to create the first one.
      </p>
    );
  }

  const items = [
    { label: "Invested", value: formatEur(Number(snapshot.invested), hidden) },
    { label: "Market value", value: formatEur(Number(snapshot.marketValue), hidden) },
    { label: "Cash", value: formatEur(Number(snapshot.cash), hidden) },
    { label: "Unrealized P/L", value: formatEur(Number(snapshot.unrealizedPl), hidden) },
    { label: "Realized P/L", value: formatEur(Number(snapshot.realizedPl), hidden) },
  ];

  return (
    // O total a mandar e os outros cinco a apoiar, como no resumo do ano.
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-muted-foreground">
          Portfolio total
        </span>
        <span className="text-5xl font-bold tracking-tight tabular-nums">
          {formatEur(Number(snapshot.totalValue), hidden)}
        </span>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        {items.map((i) => (
          <div key={i.label} className="flex flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{i.label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{i.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
