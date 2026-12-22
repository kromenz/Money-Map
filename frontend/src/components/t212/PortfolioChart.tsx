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
  type RangePoint,
} from "@/lib/chart-range";
import { chartSummary, latestValues, type SeriesKey } from "@/lib/chart-summary";
import { chartData } from "@/lib/t212-metrics";
import {
  HIDDEN,
  formatDay,
  formatEur,
  formatSignedEur,
  formatSignedPercent,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { localIsoDate } from "@/lib/new-year";
import { eurTooltipFormatter } from "@/components/chart-tooltip-eur";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import type { ChartPoint } from "@/types/t212";
import { Panel } from "./Panel";
import { toneOf } from "./tone";

// As cores vivem so aqui: o <ChartStyle> do ui/chart.tsx transforma cada
// entrada com "color" numa custom property --color-<chave>.
//
// "from orders" nao e enfeite: o "Invested" do topo e o custo que a corretora
// reporta, e esta linha e refeita a partir das ordens, que ignora taxas e nao
// ve titulos transferidos de outra corretora. Podem divergir sem que nenhum
// esteja errado.
//
// Sao dois pares, e a ordem diz quais: o total da conta le-se contra o que la
// foi depositado, o valor de mercado contra o que foi investido. Cruzar os
// pares engana -- o valor de mercado nao conta o dinheiro parado, e posto ao
// lado dos depositos parecia uma perda que nao existe.
const config = {
  totalValue: { label: "Account value", color: "var(--foreground)" },
  deposited: { label: "Net deposits", color: "var(--chart-3)" },
  marketValue: { label: "Market value", color: "var(--gain)" },
  invested: { label: "Invested (from orders)", color: "var(--chart-savings)" },
} satisfies ChartConfig;

const SERIES = Object.keys(config) as SeriesKey[];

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

// O ponto debaixo do rato: um anel da cor do cartao separa-o da linha.
const ACTIVE_DOT = { r: 5, stroke: "var(--card)", strokeWidth: 2 };

/**
 * Os pontos de uma linha medida. Uma bolinha em cada dia enchia a linha de
 * contas; so ficam as duas que dizem alguma coisa:
 *
 * - a ultima medicao, maior e com um halo, que e para onde o olho vai;
 * - um dia medido sozinho, sem vizinhos, que sem bolinha nao se via de todo --
 *   uma linha precisa de dois pontos para existir.
 */
function measuredDot(rows: RangePoint[], key: "totalValue" | "marketValue", color: string) {
  let lastIndex = -1;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i][key] !== null) {
      lastIndex = i;
      break;
    }
  }

  function Dot({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) {
    const k = `${key}-${index}`;
    if (cx == null || cy == null || index == null || rows[index]?.[key] == null) {
      return <g key={k} />;
    }

    if (index === lastIndex) {
      return (
        <g key={k}>
          <circle cx={cx} cy={cy} r={9} fill={color} opacity={0.18} />
          <circle cx={cx} cy={cy} r={4} fill={color} stroke="var(--card)" strokeWidth={2} />
        </g>
      );
    }

    const alone = rows[index - 1]?.[key] == null && rows[index + 1]?.[key] == null;
    return alone ? <circle key={k} cx={cx} cy={cy} r={2.5} fill={color} /> : <g key={k} />;
  }

  return Dot;
}

/**
 * connectNulls fica a false de proposito. Um dia sem snapshot e um dia em que a
 * app nao correu: ligar os pontos por cima desenhava uma medicao que nunca
 * existiu.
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

  const summary = useMemo(() => chartSummary(data, range === "All"), [data, range]);
  const latest = useMemo(() => latestValues(data), [data]);

  const start = data[0]?.time ?? 0;
  const end = data.at(-1)?.time ?? 0;

  return (
    <Panel
      title="Portfolio over time"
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
          {/* Os numeros a vista, sem ser preciso passar o rato: quanto a conta
              cresceu por si no periodo escolhido, e quanto la foi posto. O
              total nao se repete aqui -- e o "Portfolio total" do topo da
              pagina, sempre o mesmo numero, e so tirava altura ao grafico. */}
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <dl className="flex gap-x-8">
              <div className="flex flex-col gap-1">
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {/* O dia vem da primeira medicao do periodo, que pode ser
                      mais tarde do que o inicio dele. */}
                  {summary.since ? `Gain since ${formatDay(summary.since, today)}` : "Gain, all time"}
                </dt>
                <dd
                  className={cn(
                    "text-3xl font-bold tracking-tight tabular-nums sm:text-4xl",
                    !hidden && summary.gain !== null && toneOf(summary.gain)
                  )}>
                  {summary.gain === null ? "—" : formatSignedEur(summary.gain, hidden)}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Return
                </dt>
                <dd
                  className={cn(
                    "text-3xl font-bold tracking-tight tabular-nums sm:text-4xl",
                    !hidden && summary.gain !== null && toneOf(summary.gain)
                  )}>
                  {hidden && summary.gainRate !== null
                    ? HIDDEN
                    : formatSignedPercent(summary.gainRate)}
                </dd>
              </div>
            </dl>

            {/* Na mesma linha dos outros numeros: numa linha so sua tirava
                altura ao grafico, que e quem mais precisa dela. */}
            {summary.deposited !== null && (
              <p className="mb-1 flex w-fit items-center gap-2 rounded-full bg-muted px-3 py-1.5 text-sm">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full"
                  style={{ background: config.deposited.color }}
                />
                <span className="font-semibold tabular-nums">
                  {formatEur(summary.deposited, hidden)}
                </span>
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Net deposits
                </span>
              </p>
            )}
          </div>

          {/* A legenda leva o ultimo valor de cada linha: e ela que diz os
              numeros do fim do grafico sem os escrever por cima das linhas. */}
          <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-muted-foreground">
            {SERIES.map((key) => (
              <li key={key} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-[3px]"
                  style={{ background: config[key].color }}
                />
                {config[key].label}
                {latest[key] !== null && (
                  <span className="font-medium tabular-nums text-foreground">
                    {formatEur(latest[key], hidden)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <ChartContainer
            config={config}
            className="aspect-auto h-[300px] w-full xl:h-auto xl:min-h-[340px] xl:flex-1">
            <LineChart data={data} margin={{ top: 12, left: 0, right: 16 }}>
              <CartesianGrid vertical={false} strokeDasharray="2 6" strokeOpacity={0.6} />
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
              {/* Pela ordem do config, que e a da legenda e a do tooltip.

                  Dois tracos para duas naturezas: o que foi medido e curva
                  cheia, o que e so um nivel de referencia (depositado,
                  investido) e degrau tracejado e mais fino. Assim a diferenca
                  nao depende so da cor. */}
              {/* Sem preenchimento por baixo: com dias por medir, cada troco
                  solto virava uma coluna cinzenta ate ao eixo. */}
              <Line
                type="monotone"
                dataKey="totalValue"
                stroke="var(--color-totalValue)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={measuredDot(data, "totalValue", "var(--color-totalValue)")}
                activeDot={ACTIVE_DOT}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="stepAfter"
                dataKey="deposited"
                stroke="var(--color-deposited)"
                strokeWidth={1.5}
                strokeDasharray="5 4"
                dot={false}
                activeDot={ACTIVE_DOT}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="marketValue"
                stroke="var(--color-marketValue)"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={measuredDot(data, "marketValue", "var(--color-marketValue)")}
                activeDot={ACTIVE_DOT}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="stepAfter"
                dataKey="invested"
                stroke="var(--color-invested)"
                strokeWidth={1.5}
                strokeDasharray="5 4"
                dot={false}
                activeDot={ACTIVE_DOT}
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
