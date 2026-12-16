"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import {
  CHART_RANGES,
  dateTicks,
  formatTick,
  rangeSeries,
  type ChartRange,
} from "@/lib/chart-range";
import { chartData } from "@/lib/t212-metrics";
import { formatDay } from "@/lib/format";
import { localIsoDate } from "@/lib/new-year";
import { eurTooltipFormatter } from "@/components/chart-tooltip-eur";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import type { ChartPoint } from "@/types/t212";
import { Panel } from "./Panel";

// As cores vivem so aqui: o <ChartStyle> do ui/chart.tsx transforma cada
// entrada com "color" numa custom property --color-<chave>.
//
// "from orders" nao e enfeite: o "Invested" do topo e o custo que a corretora
// reporta, e esta linha e refeita a partir das ordens, que ignora taxas e nao
// ve titulos transferidos de outra corretora. Podem divergir sem que nenhum
// esteja errado.
const config = {
  invested: { label: "Invested (from orders)", color: "var(--chart-savings)" },
  marketValue: { label: "Market value", color: "var(--gain)" },
} satisfies ChartConfig;

const RANGE_NAMES: Record<ChartRange, string> = {
  "1W": "Last week",
  "1M": "Last month",
  "3M": "Last 3 months",
  "6M": "Last 6 months",
  "1Y": "Last year",
  All: "All time",
};

const axisEur = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
  notation: "compact",
  minimumFractionDigits: 0,
  // Duas casas: num periodo curto, com uma, marcas vizinhas liam-se iguais.
  maximumFractionDigits: 2,
});

/**
 * connectNulls fica a false de proposito. Um dia sem snapshot e um dia em que a
 * app nao correu: ligar os pontos por cima desenhava uma medicao que nunca
 * existiu. Dai as bolinhas no valor de mercado -- sem elas, um dia medido
 * sozinho nao se via.
 */
export function PortfolioChart({ points }: { points: ChartPoint[] }) {
  const hidden = useHiddenValues();
  const [range, setRange] = useState<ChartRange>("All");
  const today = localIsoDate();
  const data = useMemo(
    () => rangeSeries(chartData(points), range, today),
    [points, range, today]
  );
  const formatter = useMemo(() => eurTooltipFormatter(config, undefined, hidden), [hidden]);

  const start = data[0]?.time ?? 0;
  const end = data.at(-1)?.time ?? 0;

  return (
    <Panel
      title="Invested vs market value"
      actions={
        <div role="group" aria-label="Period" className="flex gap-0.5 rounded-lg bg-muted p-1">
          {CHART_RANGES.map((r) => (
            <Button
              key={r}
              type="button"
              size="sm"
              variant={r === range ? "default" : "ghost"}
              aria-pressed={r === range}
              aria-label={RANGE_NAMES[r]}
              onClick={() => setRange(r)}
              className="h-8 min-w-10">
              {r}
            </Button>
          ))}
        </div>
      }>
      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          There is no history to draw yet. The first sync brings in every order;
          the market value only starts being measured from today.
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            {Object.entries(config).map(([key, c]) => (
              <li key={key} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-[3px]"
                  style={{ background: c.color }}
                />
                {c.label}
              </li>
            ))}
          </ul>
          <ChartContainer
            config={config}
            className="aspect-auto h-[300px] w-full xl:h-auto xl:min-h-[340px] xl:flex-1">
            <LineChart data={data} margin={{ top: 8, left: 0, right: 16 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="time"
                type="number"
                scale="time"
                domain={[start, end]}
                ticks={dateTicks(start, end)}
                tickFormatter={(t: number) => formatTick(t, start, end)}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={16}
              />
              {/* Com os valores tapados o eixo desaparece: as linhas continuam a
                  dizer a forma e a distancia entre elas.
                  Desde sempre parte do zero. Num periodo curto isso espalmava
                  as duas linhas no topo, e o eixo ajusta-se a elas. */}
              <YAxis
                tickLine={false}
                axisLine={false}
                width={60}
                hide={hidden}
                domain={range === "All" ? [0, "auto"] : ["auto", "auto"]}
                tickFormatter={(v: number) => axisEur.format(v)}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={formatter}
                    labelFormatter={(_, payload) =>
                      formatDay(payload?.[0]?.payload?.date ?? today, today)
                    }
                  />
                }
              />
              <Line
                type="stepAfter"
                dataKey="invested"
                stroke="var(--color-invested)"
                dot={false}
                strokeWidth={2}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="marketValue"
                stroke="var(--color-marketValue)"
                dot={{ r: 2.5, fill: "var(--color-marketValue)", strokeWidth: 0 }}
                activeDot={{ r: 4 }}
                strokeWidth={2}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ChartContainer>
        </>
      )}
    </Panel>
  );
}
