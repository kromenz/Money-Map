"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fetchOrders } from "@/services/t212.service";
import { HIDDEN, formatDay, formatEur, formatMoney } from "@/lib/format";
import { formatQuantity, tickerSymbol } from "@/lib/t212-metrics";
import { localIsoDate } from "@/lib/new-year";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { cn } from "@/lib/utils";
import type { Holding } from "@/types/t212";
import { InstrumentLogo } from "./InstrumentLogo";
import { Pager } from "./Pager";
import { Panel } from "./Panel";

const PAGE = 10;

type SideFilter = "ALL" | "BUY" | "SELL";

const SIDES: { value: SideFilter; label: string }[] = [
  { value: "ALL", label: "Buys and sells" },
  { value: "BUY", label: "Buys only" },
  { value: "SELL", label: "Sells only" },
];

const TH = "py-2 pl-4 font-medium whitespace-nowrap first:pl-0 @3xl:pl-8 @7xl:pl-16";
const TD = "py-2.5 pl-4 whitespace-nowrap first:pl-0 @3xl:pl-8 @7xl:pl-16";

/**
 * A ordem so traz o ticker: o nome e a moeda vem da posicao em carteira. De um
 * titulo ja vendido por completo fica o simbolo, e o preco sem moeda.
 */
export function OrdersTable({ holdings }: { holdings: Map<string, Holding> }) {
  // A quantidade e o valor da ordem sao tapados. O preco por accao e a taxa de
  // cambio ficam: sao cotacoes de mercado e, sem a quantidade, nao dizem
  // quanto se investiu.
  const hidden = useHiddenValues();
  const today = localIsoDate();
  const [ticker, setTicker] = useState("");
  const [side, setSide] = useState<SideFilter>("ALL");
  const [offset, setOffset] = useState(0);

  const { data } = useQuery({
    queryKey: ["t212-orders", ticker, side, offset],
    queryFn: () =>
      fetchOrders({
        ticker: ticker || undefined,
        side: side === "ALL" ? undefined : side,
        limit: PAGE,
        offset,
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <Panel
      title="Orders"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted-foreground" />
            <Input
              value={ticker}
              onChange={(e) => {
                setTicker(e.target.value.trim());
                setOffset(0);
              }}
              aria-label="Filter by ticker"
              placeholder="Filter by ticker"
              className="h-10 w-44 pl-9"
            />
          </div>
          <Select
            items={SIDES}
            value={side}
            onValueChange={(v) => {
              if (v === null) return;
              setSide(v);
              setOffset(0);
            }}>
            <SelectTrigger aria-label="Side" className="w-40 px-3 data-[size=default]:h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="end">
              {SIDES.map((s) => (
                <SelectItem key={s.value} value={s.value} className="py-1.5">
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }>
      {data?.total !== 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th className={cn(TH, "text-left")}>Instrument</th>
              <th className={cn(TH, "hidden text-left @xl:table-cell")}>Date</th>
              <th className={cn(TH, "text-left")}>Side</th>
              <th className={cn(TH, "hidden text-right @lg:table-cell")}>Qty</th>
              <th className={cn(TH, "hidden text-right @2xl:table-cell")}>Price</th>
              <th className={cn(TH, "hidden text-right @4xl:table-cell")}>FX rate</th>
              <th className={cn(TH, "text-right")}>Value</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((o) => {
              const held = holdings.get(o.ticker);
              const symbol = tickerSymbol(o.ticker);
              const name = held?.name || symbol;

              return (
                <tr
                  key={o.externalId}
                  className="border-b transition-colors last:border-0 hover:bg-muted/40">
                  <td className={cn(TD, "w-full max-w-0")}>
                    <div className="flex min-w-0 items-center gap-3">
                      <InstrumentLogo ticker={o.ticker} name={name} />
                      <div className="min-w-0">
                        <p className="truncate font-medium" title={name}>
                          {name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {name !== symbol && symbol}
                          {/* A data so tem coluna propria quando cabe. */}
                          <span className="@xl:hidden">
                            {name !== symbol && " · "}
                            {formatDay(o.filledAt, today)}
                          </span>
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={cn(TD, "hidden text-muted-foreground @xl:table-cell")}>
                    {formatDay(o.filledAt, today)}
                  </td>
                  <td className={TD}>
                    <span
                      className={cn(
                        "rounded-md bg-muted px-2 py-1 text-xs font-medium",
                        o.side === "BUY" ? "text-gain" : "text-destructive"
                      )}>
                      {o.side === "BUY" ? "Buy" : "Sell"}
                    </span>
                  </td>
                  <td className={cn(TD, "hidden text-right tabular-nums @lg:table-cell")}>
                    {hidden ? HIDDEN : formatQuantity(o.quantity)}
                  </td>
                  <td className={cn(TD, "hidden text-right tabular-nums @2xl:table-cell")}>
                    {formatMoney(Number(o.price), held?.currency ?? "")}
                  </td>
                  <td
                    className={cn(
                      TD,
                      "hidden text-right text-muted-foreground tabular-nums @4xl:table-cell"
                    )}>
                    {o.fxRate ? Number(o.fxRate).toFixed(4) : "—"}
                  </td>
                  <td className={cn(TD, "text-right font-medium tabular-nums")}>
                    {formatEur(Math.abs(Number(o.netValue)), hidden)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <Pager
        offset={offset}
        size={PAGE}
        total={data?.total}
        empty="No orders"
        onChange={setOffset}
      />
    </Panel>
  );
}
