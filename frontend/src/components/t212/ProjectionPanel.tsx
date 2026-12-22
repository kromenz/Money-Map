"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { Minus, Plus } from "lucide-react";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { eurTooltipFormatter } from "@/components/chart-tooltip-eur";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { useProjectionSettings } from "@/hooks/useProjectionSettings";
import { chartSummary } from "@/lib/chart-summary";
import { HIDDEN, formatEur, formatSignedPercent } from "@/lib/format";
import { localIsoDate } from "@/lib/new-year";
import {
  DEFAULT_SETTINGS,
  HORIZONS,
  MAX_MONTHLY,
  MAX_RATE,
  SCENARIOS,
  averageMonthlyDeposit,
  clampMonthly,
  clampRate,
  project,
  type Scenario,
} from "@/lib/projection";
import { chartData } from "@/lib/t212-metrics";
import type { ChartPoint, Snapshot } from "@/types/t212";
import { Panel } from "./Panel";

// A ordem e a da legenda e a do tooltip: do cenario mais alto para o mais
// baixo, como as linhas ficam no grafico, e o dinheiro posto no fim.
//
// "Money put in" leva a cor dos "Net deposits" do grafico de cima: e a mesma
// ideia, continuada para a frente.
const config = {
  optimistic: { label: "Optimistic", color: "var(--gain)" },
  base: { label: "Base", color: "var(--foreground)" },
  cautious: { label: "Cautious", color: "var(--chart-savings)" },
  contributed: { label: "Money put in", color: "var(--chart-3)" },
} satisfies ChartConfig;

const ORDER = ["optimistic", "base", "cautious"] as const satisfies readonly Scenario[];

const axisEur = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
  notation: "compact",
  maximumFractionDigits: 1,
});

const ACTIVE_DOT = { r: 5, stroke: "var(--card)", strokeWidth: 2 };

// Uma marca por ano enchia o eixo aos vinte e aos trinta.
const tickStep = (years: number) => (years <= 5 ? 1 : years <= 10 ? 2 : 5);

// 5 e nao 5.000000000000001: a taxa guarda-se em fraccao e mostra-se em %.
const asPercent = (rate: number) => Math.round(rate * 10000) / 100;

/**
 * Um campo numerico que deixa escrever. O valor so sobe quando o texto e um
 * numero; ate la o rascunho fica como esta, senao apagar o campo para escrever
 * outro valor punha la um zero a meio do gesto.
 */
function NumberField({
  label,
  hint,
  value,
  suffix,
  max,
  step,
  masked = false,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  suffix: string;
  max: number;
  step: number;
  /** Com os valores tapados, um campo de montante nao pode mostra-lo. */
  masked?: boolean;
  onCommit: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);

  // O valor pode mudar por fora (o Reset, a media a chegar): fora de uma
  // edicao, o campo acompanha.
  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  // Um passo para cima ou para baixo, a partir do valor em vigor e nao do
  // rascunho. Arredonda ao centimo: 0.1 + 0.2 nao pode aparecer no campo.
  const nudge = (direction: 1 | -1) => {
    const next = Math.min(Math.max(Math.round((value + direction * step) * 100) / 100, 0), max);
    setDraft(String(next));
    onCommit(next);
  };

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </label>
      {/* Um so campo com os dois botoes dentro: o menos a esquerda, o mais a
          direita, e o numero com a unidade ao meio. As setinhas nativas do
          type="number" ficavam por cima da unidade e eram um alvo de 8px. */}
      <div className="flex h-9 items-center rounded-lg border border-input bg-transparent transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ml-0.5 shrink-0 text-muted-foreground"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={masked || value <= 0}
          onClick={() => nudge(-1)}>
          <Minus aria-hidden="true" />
        </Button>
        <div className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
          <Input
            id={id}
            // Texto e nao number: sem setinhas nativas, e a virgula decimal do
            // teclado portugues passa.
            type="text"
            inputMode="decimal"
            autoComplete="off"
            readOnly={masked}
            value={masked ? HIDDEN : draft}
            // A largura segue o texto, para a unidade ficar encostada ao
            // numero e o par ficar centrado.
            style={{ width: `${Math.max((masked ? HIDDEN : draft).length, 1) + 0.5}ch` }}
            className="h-7 min-w-0 max-w-full border-0 bg-transparent p-0 text-center font-medium tabular-nums focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
            onFocus={(e) => {
              setEditing(true);
              e.target.select();
            }}
            onBlur={() => setEditing(false)}
            onChange={(e) => {
              setDraft(e.target.value);
              const text = e.target.value.trim().replace(",", ".");
              const parsed = Number(text);
              if (text !== "" && Number.isFinite(parsed)) onCommit(parsed);
            }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              nudge(e.key === "ArrowUp" ? 1 : -1);
            }}
          />
          <span aria-hidden="true" className="shrink-0 text-xs text-muted-foreground">
            {suffix}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="mr-0.5 shrink-0 text-muted-foreground"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={masked || value >= max}
          onClick={() => nudge(1)}>
          <Plus aria-hidden="true" />
        </Button>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Para onde a conta pode ir: tres curvas de juro composto a partir do valor de
 * hoje, com o que se la poe todos os meses.
 *
 * As taxas sao escolhas de quem olha, nao previsoes -- e por isso que sao tres
 * linhas limpas e nao um leque de percentis, que parecia saber mais do que
 * sabe. O retorno real da conta aparece ao lado so para dar escala.
 */
export function ProjectionPanel({
  points,
  snapshot,
}: {
  points: ChartPoint[];
  snapshot: Snapshot | null;
}) {
  const hidden = useHiddenValues();
  const [settings, save] = useProjectionSettings();
  const today = localIsoDate();

  const history = useMemo(() => chartData(points), [points]);
  const average = useMemo(() => Math.round(averageMonthlyDeposit(history, today)), [history, today]);
  const returnSoFar = useMemo(() => chartSummary(history, true).gainRate, [history]);

  const usingAverage = settings.monthly === null;
  const monthly = settings.monthly ?? average;
  const start = snapshot ? Number(snapshot.totalValue) : null;

  const data = useMemo(
    () => (start === null ? [] : project(start, monthly, settings.rates, settings.years)),
    [start, monthly, settings.rates, settings.years]
  );
  const formatter = useMemo(() => eurTooltipFormatter(config, undefined, hidden), [hidden]);

  const horizon = (
    <div role="group" aria-label="Horizon" className="flex gap-0.5 rounded-lg bg-muted p-1">
      {HORIZONS.map((years) => (
        <Button
          key={years}
          type="button"
          size="sm"
          variant={years === settings.years ? "default" : "ghost"}
          aria-pressed={years === settings.years}
          aria-label={`${years} years`}
          onClick={() => save({ ...settings, years })}
          className="h-8 min-w-10">
          {years}y
        </Button>
      ))}
    </div>
  );

  if (start === null) {
    return (
      <Panel title="Projection">
        <p className="text-sm text-muted-foreground">
          The projection starts from the account value, and it has not been
          measured yet. Sync to take the first snapshot.
        </p>
      </Panel>
    );
  }

  const end = data.at(-1)!;
  const step = tickStep(settings.years);
  const ticks = data.filter((p) => p.year % step === 0).map((p) => p.year);
  const thisYear = Number(today.slice(0, 4));
  const changed = JSON.stringify(settings) !== JSON.stringify({ ...DEFAULT_SETTINGS, years: settings.years });

  return (
    <Panel title="Projection" actions={horizon}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 @2xl:grid-cols-4">
        <NumberField
          label="Monthly"
          suffix="€"
          max={MAX_MONTHLY}
          step={50}
          value={monthly}
          masked={hidden}
          hint={usingAverage ? "average of your last six months" : "your own figure"}
          onCommit={(value) => save({ ...settings, monthly: clampMonthly(value) })}
        />
        {SCENARIOS.map((scenario) => (
          <NumberField
            key={scenario}
            label={config[scenario].label}
            suffix="% / yr"
            max={MAX_RATE * 100}
            step={0.5}
            value={asPercent(settings.rates[scenario])}
            onCommit={(value) =>
              save({
                ...settings,
                rates: { ...settings.rates, [scenario]: clampRate(value / 100) },
              })
            }
          />
        ))}
      </div>

      <ChartContainer config={config} className="aspect-auto h-[280px] w-full">
        <LineChart data={data} margin={{ top: 12, left: 0, right: 16 }}>
          <CartesianGrid vertical={false} strokeDasharray="2 6" strokeOpacity={0.6} />
          <XAxis
            dataKey="year"
            type="number"
            domain={[0, settings.years]}
            ticks={ticks}
            tickFormatter={(year: number) => (year === 0 ? "Now" : `${year}y`)}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
          />
          {/* Com os valores tapados o eixo desaparece, como no grafico de
              cima: fica a forma das curvas e a distancia entre elas. */}
          <YAxis
            tickLine={false}
            axisLine={false}
            width={60}
            hide={hidden}
            tickFormatter={(v: number) => axisEur.format(v)}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                formatter={formatter}
                labelFormatter={(_, payload) => {
                  const year = Number(payload?.[0]?.payload?.year ?? 0);
                  if (year === 0) return "Now";
                  return `In ${year} ${year === 1 ? "year" : "years"} (${thisYear + year})`;
                }}
              />
            }
          />
          {ORDER.map((scenario) => (
            <Line
              key={scenario}
              type="monotone"
              dataKey={scenario}
              stroke={`var(--color-${scenario})`}
              strokeWidth={scenario === "base" ? 2.5 : 2}
              strokeLinecap="round"
              dot={false}
              activeDot={ACTIVE_DOT}
              isAnimationActive={false}
            />
          ))}
          {/* Tracejada e mais fina, como os niveis de referencia do grafico de
              cima: nao e um cenario, e o chao de todos eles. */}
          <Line
            type="linear"
            dataKey="contributed"
            stroke="var(--color-contributed)"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            dot={false}
            activeDot={ACTIVE_DOT}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>

      {/* O fim de cada curva, por extenso: e a legenda do grafico e a resposta
          ao mesmo tempo. */}
      <dl className="grid gap-x-6 gap-y-4 @xl:grid-cols-3">
        {ORDER.map((scenario) => (
          <div key={scenario} className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: config[scenario].color }}
              />
              {config[scenario].label} · {asPercent(settings.rates[scenario])}%
            </dt>
            <dd className="text-xl font-semibold tabular-nums sm:text-2xl">
              {formatEur(end[scenario], hidden)}
            </dd>
            <dd className="text-sm text-muted-foreground">
              {formatEur(end[scenario] - end.contributed, hidden)} from returns
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        <p className="flex items-start gap-x-2">
          <span
            aria-hidden="true"
            className="mt-[0.6em] h-0 w-4 shrink-0 border-t-2 border-dashed"
            style={{ borderColor: config.contributed.color }}
          />
          <span>
            Money put in by {thisYear + settings.years}:{" "}
            <span className="font-medium tabular-nums text-foreground">
              {formatEur(end.contributed, hidden)}
            </span>{" "}
            (today&apos;s account value plus {formatEur(monthly, hidden)} a month).
          </span>
        </p>
        {returnSoFar !== null && (
          <p>
            For scale, your account&apos;s return so far is{" "}
            <span className="font-medium tabular-nums text-foreground">
              {formatSignedPercent(returnSoFar)}
            </span>{" "}
            (all time, not annualised).
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p>A scenario, not a forecast. The rates are your assumptions.</p>
          {changed && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => save({ ...DEFAULT_SETTINGS, years: settings.years })}>
              Reset
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}
