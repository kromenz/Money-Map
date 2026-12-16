"use client";

import { formatEur, formatSignedEur, formatSignedPercent } from "@/lib/format";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { cn } from "@/lib/utils";
import type { Snapshot } from "@/types/t212";
import { toneOf } from "./tone";

/**
 * O total a esquerda e os outros cinco a partir do centro, num so cartao: a
 * pagina e para ser lida de uma vez, e um cartao por numero empurrava o grafico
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

  const invested = Number(snapshot.invested);
  const unrealized = Number(snapshot.unrealizedPl);
  const realized = Number(snapshot.realizedPl);

  const items: { label: string; value: string; tone?: string; note?: string }[] = [
    { label: "Invested", value: formatEur(invested, hidden) },
    { label: "Market value", value: formatEur(Number(snapshot.marketValue), hidden) },
    { label: "Cash", value: formatEur(Number(snapshot.cash), hidden) },
    {
      label: "Unrealized P/L",
      value: formatSignedEur(unrealized, hidden),
      tone: toneOf(unrealized),
      // Sobre o custo das posicoes abertas, que e o que o unrealizedPl mede.
      note: invested === 0 ? undefined : formatSignedPercent(unrealized / invested),
    },
    { label: "Realized P/L", value: formatSignedEur(realized, hidden), tone: hidden ? undefined : toneOf(realized) },
  ];

  return (
    <section className="grid items-center gap-x-8 gap-y-6 rounded-xl border bg-card p-5 lg:p-6 xl:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-muted-foreground">Portfolio total</span>
        <span className="text-4xl font-bold tracking-tight tabular-nums sm:text-5xl 2xl:text-6xl">
          {formatEur(Number(snapshot.totalValue), hidden)}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 min-[112rem]:grid-cols-5 min-[112rem]:gap-x-4">
        {items.map((i) => (
          <div key={i.label} className="flex flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{i.label}</dt>
            <dd
              className={cn(
                "text-xl font-semibold tabular-nums sm:text-2xl",
                i.tone
              )}>
              {i.value}
              {i.note && <span className="block text-sm font-medium">{i.note}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
