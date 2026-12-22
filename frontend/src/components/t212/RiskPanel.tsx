"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { formatEur, formatPercent, formatSignedEur, MONTH_NAMES } from "@/lib/format";
import { localIsoDate } from "@/lib/new-year";
import { LIMITS, depositedThisMonth, riskChecks } from "@/lib/portfolio-risk";
import { chartData } from "@/lib/t212-metrics";
import { cn } from "@/lib/utils";
import { fetchRemaining } from "@/services/remaining.service";
import type { ChartPoint, Holding, Snapshot } from "@/types/t212";
import { Panel } from "./Panel";

const pct = (fraction: number) => `${Math.round(fraction * 100)}%`;
const width = (fraction: number) => `${Math.min(Math.max(fraction, 0), 1) * 100}%`;

// As cores das moedas vem da paleta das fatias da carteira, mas a partir da
// segunda: a primeira e um vermelho, e neste cartao vermelho quer dizer
// "passou a linha".
const sliceColor = (i: number) => (i < 4 ? `var(--chart-${i + 2})` : "var(--muted-foreground)");

/** O risco no sitio da linha: atravessa a barra para se ver com ela cheia. */
function LimitMark({ at }: { at: number }) {
  return (
    <span
      aria-hidden="true"
      className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground ring-2 ring-card"
      style={{ left: width(at) }}
    />
  );
}

/** "Over the 20% line" ou "Under the 20% line": o estado por escrito, nao so a cor. */
function Verdict({ over, limit, subject }: { over: boolean; limit: number; subject?: string }) {
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 text-xs",
        over ? "font-medium text-destructive" : "text-muted-foreground"
      )}>
      {over && <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />}
      {subject ? `${subject} is ${over ? "over" : "under"}` : over ? "Over" : "Under"} the{" "}
      {pct(limit)} line
    </p>
  );
}

/**
 * Uma verificacao: o que mede, o numero, e uma barra com a linha marcada. O
 * numero diz quanto; a barra diz a que distancia da linha.
 */
function Meter({
  label,
  detail,
  value,
  limit,
  over = false,
}: {
  label: string;
  detail?: string;
  value: number | null;
  /** Sem linha, a barra so mostra a parte -- e o caso do dinheiro parado. */
  limit?: number;
  over?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-medium">{label}</h3>
          {detail && (
            <p className="truncate text-xs text-muted-foreground" title={detail}>
              {detail}
            </p>
          )}
        </div>
        <p
          className={cn(
            "shrink-0 text-2xl font-semibold leading-none tracking-tight tabular-nums",
            over && "text-destructive"
          )}>
          {formatPercent(value)}
        </p>
      </div>
      <div className="relative h-2 rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", over ? "bg-destructive" : "bg-foreground/70")}
          style={{ width: width(value ?? 0) }}
        />
        {limit !== undefined && <LimitMark at={limit} />}
      </div>
      {limit !== undefined && <Verdict over={over} limit={limit} />}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted/60 px-3.5 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-xl font-semibold tracking-tight tabular-nums", tone)}>{value}</dd>
    </div>
  );
}

/**
 * O que a carteira tem de concentrado, e se este mes ainda cabe mais.
 *
 * Nao e conselho nem sinal de compra: sao tres linhas fixas e a distancia a
 * cada uma. As percentagens ficam a vista com os valores tapados -- dizem a
 * forma da carteira, nao o tamanho dela.
 */
export function RiskPanel({
  holdings,
  snapshot,
  points,
  leaving,
  leavingUnknown = false,
}: {
  holdings: Holding[];
  snapshot: Snapshot | null;
  points: ChartPoint[];
  /** Os tickers marcados como de saida: ficam fora dos pesos. */
  leaving: ReadonlySet<string>;
  /** As marcas nao carregaram: as contas levam tudo, e o cartao diz. */
  leavingUnknown?: boolean;
}) {
  const hidden = useHiddenValues();
  const today = localIsoDate();
  const year = Number(today.slice(0, 4));
  const monthIndex = Number(today.slice(5, 7)) - 1;

  const report = useMemo(
    () => riskChecks(holdings, snapshot, leaving),
    [holdings, snapshot, leaving]
  );
  const deposited = useMemo(() => depositedThisMonth(chartData(points), today), [points, today]);

  // A mesma chave do dashboard, de proposito: partilha a cache, e tudo o que
  // la invalida a grelha (um lancamento, um import) refresca tambem isto.
  // Nao se calcula de novo -- e o numero da linha "Monthly remaining" da folha.
  const remaining = useQuery({
    queryKey: ["budget-grid", year, "remaining"],
    queryFn: () => fetchRemaining(year),
  });
  // null = a folha nao tem a linha, o mes esta vazio nela, ou nao respondeu.
  // Um travessao, nunca um zero: zero era dizer "nao sobra nada".
  const leftToSpend = remaining.data?.months?.[monthIndex] ?? null;

  const flagged = new Set(report.warnings.map((w) => w.kind));
  const overCurrency = report.warnings.find((w) => w.kind === "currency")?.currency;
  const count = report.warnings.length;

  // O resumo vai no cabecalho: quantas passaram a linha. O pormenor de cada
  // uma esta na propria barra, e repeti-lo em frases dizia tudo duas vezes.
  const status = !report.largest ? null : count > 0 ? (
    <p className="flex items-center gap-1.5 rounded-full bg-destructive/10 px-3 py-1.5 text-sm font-medium text-destructive">
      <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
      {count} of 3 over the line
    </p>
  ) : (
    <p className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-sm font-medium">
      <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-gain" />
      Nothing to flag
    </p>
  );

  return (
    <Panel title="Risk checks" actions={status}>
      {leavingUnknown && (
        <p role="alert" className="text-sm text-destructive">
          Could not load which positions are leaving. These checks count every position.
        </p>
      )}

      {report.largest ? (
        <div className="flex flex-col gap-6">
          <Meter
            label="Largest position"
            detail={report.largest.label}
            value={report.largest.weight}
            limit={LIMITS.position}
            over={flagged.has("position")}
          />
          <Meter
            label="Three largest positions"
            value={report.topThree}
            limit={LIMITS.topThree}
            over={flagged.has("top-three")}
          />

          {/* A moeda e uma barra partida e nao um medidor: interessa a divisao
              toda, e a linha so se aplica as que nao sao o euro. */}
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Currency</h3>
            <div className="relative h-2">
              <div aria-hidden="true" className="flex h-full gap-[2px] overflow-hidden rounded-full">
                {report.currencies.map(({ currency, weight }, i) => (
                  <div
                    key={currency}
                    className="min-w-1"
                    style={{ flexGrow: weight, flexBasis: 0, background: currency === overCurrency ? "var(--destructive)" : sliceColor(i) }}
                  />
                ))}
              </div>
              {/* A marca mede a primeira fatia, a maior. Com o euro a frente nao
                  ha linha nenhuma para ela passar. */}
              {!["EUR", "Unknown"].includes(report.currencies[0].currency) && (
                <LimitMark at={LIMITS.currency} />
              )}
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {report.currencies.map(({ currency, weight }, i) => (
                <li key={currency} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-[3px]"
                    style={{ background: currency === overCurrency ? "var(--destructive)" : sliceColor(i) }}
                  />
                  <span className="text-muted-foreground">{currency}</span>
                  <span
                    className={cn(
                      "font-medium tabular-nums",
                      currency === overCurrency && "text-destructive"
                    )}>
                    {formatPercent(weight)}
                  </span>
                </li>
              ))}
            </ul>
            {overCurrency ? (
              <Verdict over limit={LIMITS.currency} subject={overCurrency} />
            ) : (
              <p className="text-xs text-muted-foreground">
                No currency other than the euro is over the {pct(LIMITS.currency)} line
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {report.excluded.length > 0
            ? "Every position is marked as leaving."
            : "There are no open positions to check yet."}
        </p>
      )}

      {report.excluded.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Not counting: {report.excluded.join(", ")} (leaving)
        </p>
      )}

      <Meter
        label="Idle cash"
        detail={
          snapshot
            ? `${formatEur(Number(snapshot.cash), hidden)} of the account is not invested`
            : undefined
        }
        value={report.cashShare}
      />

      {/* Lado a lado para a pergunta "cabe mais este mes?": o que ja foi para a
          corretora e o que o orcamento ainda tem por gastar. Encostado ao
          fundo, para o cartao acabar aqui quando estica ate a altura do vizinho. */}
      <div className="mt-auto flex flex-col gap-2 border-t pt-4">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {MONTH_NAMES[monthIndex]} so far
        </h3>
        <dl className="grid grid-cols-2 gap-3">
          <Tile
            label="Sent to the broker"
            value={deposited === null ? "—" : formatSignedEur(deposited, hidden)}
          />
          <Tile
            label="Left to spend"
            value={leftToSpend === null ? "—" : formatEur(leftToSpend, hidden)}
            tone={!hidden && leftToSpend !== null && leftToSpend < 0 ? "text-destructive" : undefined}
          />
        </dl>
      </div>
    </Panel>
  );
}
