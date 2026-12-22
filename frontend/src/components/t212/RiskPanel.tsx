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

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
      <dl className="flex flex-col gap-1.5 text-sm">{children}</dl>
    </div>
  );
}

/**
 * Uma linha de um bloco. `over` marca a que passou a sua linha: a negrito e
 * com a palavra escrita, para o aviso nao depender so da cor.
 */
function Row({
  label,
  value,
  note,
  over = false,
}: {
  label: string;
  value: string;
  note?: string;
  over?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="min-w-0 truncate text-muted-foreground" title={label}>
        {label}
      </dt>
      <dd className={cn("shrink-0 font-medium tabular-nums", over && "text-destructive")}>
        {value}
        {note && <span className="ml-2 text-xs font-normal text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

const line = (limit: number) => `line at ${Math.round(limit * 100)}%`;

/**
 * O que a carteira tem de concentrado, e se este mes ainda cabe mais.
 *
 * Nao e conselho nem sinal de compra: sao tres linhas fixas e o que as passou.
 * As percentagens ficam a vista com os valores tapados -- dizem a forma da
 * carteira, nao o tamanho dela.
 */
export function RiskPanel({
  holdings,
  snapshot,
  points,
}: {
  holdings: Holding[];
  snapshot: Snapshot | null;
  points: ChartPoint[];
}) {
  const hidden = useHiddenValues();
  const today = localIsoDate();
  const year = Number(today.slice(0, 4));
  const monthIndex = Number(today.slice(5, 7)) - 1;

  const report = useMemo(() => riskChecks(holdings, snapshot), [holdings, snapshot]);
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

  return (
    <Panel title="Risk checks">
      {report.warnings.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {report.warnings.map((warning) => (
            <li
              key={warning.message}
              className="flex items-start gap-2.5 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
              <span>{warning.message}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-start gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-sm">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>
            {report.largest
              ? "Nothing to flag: no position, currency or top three is over its line."
              : "Nothing to flag: there are no open positions to check."}
          </span>
        </p>
      )}

      {report.largest && (
        <Block title="Concentration">
          <Row
            label={`Largest: ${report.largest.label}`}
            value={formatPercent(report.largest.weight)}
            note={line(LIMITS.position)}
            over={flagged.has("position")}
          />
          <Row
            label="Three largest"
            value={formatPercent(report.topThree)}
            note={line(LIMITS.topThree)}
            over={flagged.has("top-three")}
          />
        </Block>
      )}

      {report.currencies.length > 0 && (
        <Block title="Currency">
          {report.currencies.map(({ currency, weight }) => (
            <Row
              key={currency}
              label={currency}
              value={formatPercent(weight)}
              over={report.warnings.some((w) => w.currency === currency)}
            />
          ))}
        </Block>
      )}

      <Block title="Idle cash">
        <Row
          label="Cash, as a share of the account"
          value={formatPercent(report.cashShare)}
          note={snapshot ? formatEur(Number(snapshot.cash), hidden) : undefined}
        />
      </Block>

      {/* Lado a lado para a pergunta "cabe mais este mes?": o que ja foi para a
          corretora e o que o orcamento ainda tem por gastar. */}
      <Block title={`${MONTH_NAMES[monthIndex]} so far`}>
        <Row
          label="Deposited at the broker"
          value={deposited === null ? "—" : formatSignedEur(deposited, hidden)}
        />
        <Row
          label="Left to spend in the budget"
          value={leftToSpend === null ? "—" : formatEur(leftToSpend, hidden)}
          over={!hidden && leftToSpend !== null && leftToSpend < 0}
        />
      </Block>
    </Panel>
  );
}
