"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Bar, BarChart, XAxis } from "recharts";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { fetchDividends } from "@/services/t212.service";
import { dividendsByMonth, formatQuantity, tickerSymbol } from "@/lib/t212-metrics";
import { MONTH_NAMES, formatDay, formatEur, formatSignedEur } from "@/lib/format";
import { localIsoDate } from "@/lib/new-year";
import { eurTooltipFormatter } from "@/components/chart-tooltip-eur";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { InstrumentLogo } from "./InstrumentLogo";
import { Panel } from "./Panel";

const COLLAPSED = 5;

const config = {
  total: { label: "Dividends", color: "var(--gain)" },
} satisfies ChartConfig;

/** `names`: o nome de cada ticker em carteira -- o dividendo so traz o ticker. */
export function DividendsPanel({ names }: { names: Map<string, string> }) {
  const hidden = useHiddenValues();
  const today = localIsoDate();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [expanded, setExpanded] = useState(false);
  // O <ChartTooltipContent> do shadcn escreve o valor com toLocaleString() cru
  // -- passava ao lado do formatEur e, com os valores tapados, era pelo hover
  // que os montantes voltavam ao ecra.
  const formatter = useMemo(() => eurTooltipFormatter(config, undefined, hidden), [hidden]);

  const { data } = useQuery({
    queryKey: ["t212-dividends", year],
    queryFn: () => fetchDividends(year),
    // Trocar de ano nao encolhe o cartao enquanto o outro ano nao chega.
    placeholderData: keepPreviousData,
  });

  const items = data?.items ?? [];
  const months = useMemo(
    () =>
      dividendsByMonth(data?.items ?? [], year).map((m) => ({
        label: MONTH_NAMES[m.month - 1].slice(0, 3),
        total: m.total,
      })),
    [data, year]
  );

  function pickYear(next: number) {
    setYear(next);
    setExpanded(false);
  }

  return (
    <Panel
      title="Dividends"
      actions={
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10"
            aria-label="Previous year"
            onClick={() => pickYear(year - 1)}>
            <ChevronLeftIcon />
          </Button>
          <span className="text-sm tabular-nums">{year}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10"
            aria-label="Next year"
            disabled={year >= thisYear}
            onClick={() => pickYear(year + 1)}>
            <ChevronRightIcon />
          </Button>
        </div>
      }>
      <p className="text-3xl font-semibold tracking-tight tabular-nums">
        {formatEur(Number(data?.totalInEuro ?? 0), hidden)}
      </p>

      <ChartContainer config={config} className="aspect-auto h-[130px] w-full">
        <BarChart data={months} margin={{ left: 0, right: 0, bottom: 0 }}>
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            interval={0}
            tickFormatter={(v: string) => v.slice(0, 1)}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                formatter={formatter}
                labelFormatter={(_, payload) => payload?.[0]?.payload?.label}
              />
            }
          />
          <Bar dataKey="total" fill="var(--color-total)" radius={4} />
        </BarChart>
      </ChartContainer>

      {data && items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No dividends in {year}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {(expanded ? items : items.slice(0, COLLAPSED)).map((d) => {
            const name = names.get(d.ticker) ?? tickerSymbol(d.ticker);

            return (
              <li key={d.externalId} className="flex items-center gap-3 text-sm">
                <InstrumentLogo ticker={d.ticker} name={name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{name}</p>
                  <p className="truncate text-xs text-muted-foreground tabular-nums">
                    {formatDay(d.paidOn, today)}
                    {!hidden && ` · ${formatQuantity(d.quantity)} shares`}
                  </p>
                </div>
                <span className="font-medium tabular-nums text-gain">
                  {formatSignedEur(Number(d.amountInEuro), hidden)}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {items.length > COLLAPSED && (
        <Button
          type="button"
          variant="outline"
          className="mt-auto h-10 w-full"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}>
          {expanded ? "Show less" : `Show all ${items.length}`}
        </Button>
      )}
    </Panel>
  );
}
