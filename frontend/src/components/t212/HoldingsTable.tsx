"use client";

import { useMemo, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import {
  HIDDEN,
  formatEur,
  formatMoney,
  formatPercent,
  formatSignedEur,
  formatSignedPercent,
} from "@/lib/format";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import {
  formatQuantity,
  plRatio,
  tickerSymbol,
  withWeights,
  type WeightedHolding,
} from "@/lib/t212-metrics";
import { cn } from "@/lib/utils";
import type { Holding } from "@/types/t212";
import { AllocationBar } from "./AllocationBar";
import { InstrumentLogo } from "./InstrumentLogo";
import { Panel } from "./Panel";
import { ShowAllDialog } from "./ShowAllDialog";
import { toneOf } from "./tone";

const COLLAPSED = 12;

type Column = {
  key: string;
  label: string;
  value: (h: WeightedHolding) => number | string;
  render: (h: WeightedHolding, hidden: boolean, maxWeight: number) => React.ReactNode;
  /** A largura do cartao a partir da qual a coluna cabe. */
  from?: string;
};

const nameOf = (h: Holding) => h.name || tickerSymbol(h.ticker);

// A quantidade e o valor sao tapados; o preco unitario e o preco medio pago
// nao. Um preco por accao e cotacao de mercado -- diz o que a coisa custa, nao
// quanto dela se tem -- e sem a quantidade nao reconstroi carteira nenhuma.
const COLUMNS: Column[] = [
  {
    key: "ticker",
    label: "Instrument",
    value: nameOf,
    render: (h) => (
      <div className="flex min-w-0 items-center gap-3">
        <InstrumentLogo ticker={h.ticker} name={nameOf(h)} />
        <div className="min-w-0">
          <p className="truncate font-medium" title={nameOf(h)}>
            {nameOf(h)}
          </p>
          <p className="text-xs text-muted-foreground">{tickerSymbol(h.ticker)}</p>
        </div>
      </div>
    ),
  },
  {
    key: "quantity",
    label: "Qty",
    value: (h) => Number(h.quantity),
    render: (h, hidden) => (hidden ? HIDDEN : formatQuantity(h.quantity)),
    from: "hidden @lg:table-cell",
  },
  {
    key: "averagePricePaid",
    label: "Avg price",
    value: (h) => Number(h.averagePricePaid),
    render: (h) => formatMoney(Number(h.averagePricePaid), h.currency),
    from: "hidden @3xl:table-cell",
  },
  {
    key: "currentPrice",
    label: "Price",
    value: (h) => Number(h.currentPrice),
    render: (h) => formatMoney(Number(h.currentPrice), h.currency),
    from: "hidden @2xl:table-cell",
  },
  {
    key: "currentValue",
    label: "Value",
    value: (h) => Number(h.currentValue),
    render: (h, hidden) => (
      <span className="font-medium">{formatEur(Number(h.currentValue), hidden)}</span>
    ),
  },
  {
    key: "unrealizedPl",
    label: "P/L",
    value: (h) => Number(h.unrealizedPl),
    render: (h, hidden) => (
      <div className={toneOf(Number(h.unrealizedPl))}>
        <p className="font-medium">{formatSignedEur(Number(h.unrealizedPl), hidden)}</p>
        <p className="text-xs">{formatSignedPercent(plRatio(h))}</p>
      </div>
    ),
  },
  {
    key: "weight",
    label: "Weight",
    value: (h) => h.weight ?? 0,
    render: (h, _hidden, maxWeight) => (
      <div className="flex items-center justify-end gap-3">
        <span aria-hidden="true" className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-primary"
            style={{ width: `${maxWeight === 0 ? 0 : ((h.weight ?? 0) / maxWeight) * 100}%` }}
          />
        </span>
        <span className="w-12">{formatPercent(h.weight)}</span>
      </div>
    ),
    from: "hidden @4xl:table-cell",
  },
  {
    key: "fxImpact",
    label: "FX impact",
    value: (h) => Number(h.fxImpact),
    render: (h, hidden) => (
      <span className="text-muted-foreground">{formatSignedEur(Number(h.fxImpact), hidden)}</span>
    ),
    from: "hidden @5xl:table-cell",
  },
];

/**
 * Tabela normal com ordenacao num useMemo, e nao uma biblioteca: sao oito
 * colunas e uma carteira de dezenas de linhas.
 *
 * Mostra as primeiras e o resto a pedido: com dezenas de posicoes de poucos
 * euros, a lista inteira empurrava as ordens para o fundo da pagina.
 */
export function HoldingsTable({ holdings }: { holdings: Holding[] }) {
  const hidden = useHiddenValues();
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({
    key: "currentValue",
    desc: true,
  });

  const rows = useMemo(() => {
    const column = COLUMNS.find((c) => c.key === sort.key)!;

    return withWeights(holdings).sort((a, b) => {
      const va = column.value(a);
      const vb = column.value(b);
      const cmp =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb));
      return sort.desc ? -cmp : cmp;
    });
  }, [holdings, sort]);

  if (holdings.length === 0) {
    return (
      <Panel title="Holdings">
        <p className="text-sm text-muted-foreground">The portfolio is empty.</p>
      </Panel>
    );
  }

  const maxWeight = Math.max(...rows.map((r) => r.weight ?? 0));

  // A mesma tabela no cartao e no pop-up, com a mesma ordenacao: quem ordena
  // por P/L e abre a lista toda continua a ver por P/L.
  const table = (shown: WeightedHolding[], headClassName?: string) => (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          {COLUMNS.map((c, i) => {
            const active = sort.key === c.key;
            const Arrow = sort.desc ? ArrowDownIcon : ArrowUpIcon;

            return (
              <th
                key={c.key}
                aria-sort={active ? (sort.desc ? "descending" : "ascending") : undefined}
                className={cn(
                  "py-2 pl-4 font-medium whitespace-nowrap first:pl-0 @3xl:pl-6",
                  i === 0 ? "text-left" : "text-right",
                  c.from,
                  headClassName
                )}>
                <button
                  type="button"
                  onClick={() =>
                    setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : true }))
                  }
                  className={cn(
                    "inline-flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                    active && "text-foreground"
                  )}>
                  {c.label}
                  {active && <Arrow aria-hidden="true" className="size-3" />}
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {shown.map((h) => (
          <tr
            key={h.ticker}
            className="border-b transition-colors last:border-0 hover:bg-muted/40">
            {COLUMNS.map((c, i) => (
              <td
                key={c.key}
                className={cn(
                  // So espaco a esquerda: a ultima coluna visivel muda com a
                  // largura, e um espaco a direita desalinhava-a do cartao.
                  "py-2.5 pl-4 first:pl-0 @3xl:pl-6",
                  // max-w-0 com w-full: e o que deixa o nome encurtar numa
                  // celula de tabela em vez de a alargar.
                  i === 0 ? "w-full max-w-0" : "text-right whitespace-nowrap tabular-nums",
                  c.from
                )}>
                {c.render(h, hidden, maxWeight)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <Panel
      title="Holdings"
      actions={
        <span className="text-sm text-muted-foreground">
          {holdings.length} {holdings.length === 1 ? "instrument" : "instruments"}
        </span>
      }>
      <AllocationBar holdings={holdings} />

      {table(rows.slice(0, COLLAPSED))}

      {rows.length > COLLAPSED && (
        <ShowAllDialog
          title="Holdings"
          detail={`${rows.length} instruments`}
          count={rows.length}
          className="max-w-6xl">
          {/* O cabecalho fica preso ao topo. A linha e uma sombra porque a da
              <tr> nao acompanha uma celula presa; o z-10 passa-a por cima dos
              logos. */}
          {table(rows, "sticky -top-px z-10 bg-popover shadow-[inset_0_-1px_var(--border)]")}
        </ShowAllDialog>
      )}
    </Panel>
  );
}
