"use client";

import { formatEur, formatPercent } from "@/lib/format";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { deltaVsAverage, isActiveMonth } from "@/lib/budget-metrics";
import { flowSegments } from "@/lib/flow-segments";
import type { MonthDetail, MonthAverages } from "@/lib/budget-metrics";

const SERIES = {
  income: "var(--chart-income)",
  expenses: "var(--chart-expenses)",
  savings: "var(--chart-savings)",
  leftOver: "var(--flow-left)",
} as const;

function Figure({
  color,
  label,
  value,
  children,
}: {
  color: string;
  label: string;
  value: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-[3px]"
          style={{ background: color }}
        />
        {label}
      </dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
      <dd className="text-sm text-muted-foreground">{children}</dd>
    </div>
  );
}

/**
 * O numero que manda na pagina do mes: o que sobrou, e a receita partida em
 * despesa, poupanca e sobra.
 *
 * Substitui os cinco cartoes de KPI em fila. Tinham todos o mesmo peso e as
 * mesmas etiquetas do resumo do ano, e nenhum dizia a resposta a pergunta com
 * que se abre a app: "como vai o mes".
 */
export function LeftOverCard({
  detail,
  averages,
  remaining,
}: {
  detail: MonthDetail;
  averages: MonthAverages;
  /**
   * O saldo por gastar que a folha da a este mes (a linha "Monthly
   * remaining"), ja com o que transitou dos meses anteriores. null quando a
   * folha nao tem essa linha ou o mes esta vazio nela.
   */
  remaining: number | null;
}) {
  const hidden = useHiddenValues();
  // Com saldo da folha, o numero que manda e esse: e a resposta a "quanto
  // tenho por gastar". O que sobrou so deste mes -- receita menos despesa
  // menos poupanca -- continua na barra e no terceiro bloco, com o seu nome.
  // Sem saldo da folha (a de 2025 nao tem a linha) fica so a conta do mes.
  const carried = remaining !== null;
  const headline = carried ? remaining : detail.unallocated;
  const flow = flowSegments(detail.income, detail.expenses, detail.savings);

  // A mesma regra que os cartoes de KPI tinham: um desvio de menos de 0.5% e
  // ruido de arredondamento, nao noticia.
  const delta = deltaVsAverage(detail.expenses, averages.expenses);
  // Um mes sem movimento nao tem desvio para mostrar: "100% abaixo da media"
  // era verdade e nao dizia nada. A faixa deixa escolher esses meses.
  const active = isActiveMonth(detail);
  const showDelta = active && delta !== null && Math.abs(delta) >= 0.005;
  const up = (delta ?? 0) > 0;

  const incomeDelta = deltaVsAverage(detail.income, averages.income);
  const showIncomeDelta =
    detail.income > 0 && incomeDelta !== null && Math.abs(incomeDelta) >= 0.005;
  const incomeUp = (incomeDelta ?? 0) > 0;

  // A ordem e a da barra. Um segmento sem comprimento nao se desenha: a folga
  // de 2px entre segmentos deixava la uma risca que nao media nada.
  const segments = (["expenses", "savings", "leftOver"] as const).filter(
    (key) => flow[key] > 0
  );

  return (
    <section className="flex flex-col gap-5 rounded-xl border bg-card p-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-sm font-medium text-muted-foreground">
          {carried ? "Left to spend" : "Left over this month"}
        </h2>
        <p
          className={`text-5xl font-bold tracking-tight tabular-nums sm:text-6xl ${
            headline < 0 ? "text-destructive" : ""
          }`}>
          {formatEur(headline, hidden)}
        </p>
        <p className="text-sm text-muted-foreground">
          {carried
            ? "with what carried over from earlier months, as the sheet has it"
            : `of ${formatEur(detail.income, hidden)} that came in`}
        </p>
      </div>

      {/* So desenho: os tres valores estao escritos logo abaixo. As proporcoes
          ficam a vista com os valores tapados, tal como na barra dos grupos --
          e a leitura que a mascara deixa de proposito. */}
      {segments.length > 0 && (
        <div aria-hidden="true" className="flex h-[18px] gap-[2px] overflow-hidden rounded-md">
          {segments.map((key) => (
            <div
              key={key}
              style={{ flexGrow: flow[key], flexBasis: 0, background: SERIES[key] }}
            />
          ))}
        </div>
      )}

      <dl className="flex flex-wrap gap-x-10 gap-y-4">
        {/* O que entrou vem primeiro: e o todo que a barra parte, e os tres
            blocos seguintes sao as suas fatias. Sem cor de alarme no desvio --
            ganhar menos do que a media nao e um erro de quem regista. */}
        <Figure
          color={SERIES.income}
          label="Came in"
          value={formatEur(detail.income, hidden)}>
          {showIncomeDelta
            ? `${incomeUp ? "▲" : "▼"} ${Math.abs(
                Math.round((incomeDelta as number) * 100)
              )}% vs average`
            : detail.income > 0
              ? "in line with the average"
              : "no income this month"}
        </Figure>
        <Figure
          color={SERIES.expenses}
          label="Spent"
          value={formatEur(detail.expenses, hidden)}>
          {/* A seta carrega a direccao; a cor marca so o caso mau. Nao ha verde
              de "bom": colidia com a serie da receita, e este painel existe
              para assinalar problemas, nao para dar os parabens. */}
          {showDelta ? (
            <span className={up ? "font-medium text-destructive" : ""}>
              {up ? "▲" : "▼"} {Math.abs(Math.round((delta as number) * 100))}% vs
              average
            </span>
          ) : active ? (
            "in line with the average"
          ) : (
            "no movement this month"
          )}
        </Figure>
        <Figure
          color={SERIES.savings}
          label="Saved"
          value={formatEur(detail.savings, hidden)}>
          {/* A taxa fica fora do tapume: e uma razao entre dois montantes, nao
              diz nenhum deles. */}
          {/* Sem receita nao ha taxa: o formatPercent devolvia um travessao e
              a linha ficava "— of income". */}
          {detail.savingsRate === null
            ? "no income this month"
            : `${formatPercent(detail.savingsRate)} of income`}
        </Figure>
        <Figure
          color={SERIES.leftOver}
          // Com o saldo da folha la em cima, este bloco tem de dizer que e so
          // o mes -- dois "left over" com numeros diferentes lado a lado era o
          // engano que isto veio corrigir.
          label={carried ? "This month alone" : "Left over"}
          value={formatEur(detail.unallocated, hidden)}>
          {flow.overspent
            ? "spent more than came in"
            : carried
              ? "came in, minus spent and saved"
              : "not yet given a job"}
        </Figure>
      </dl>
    </section>
  );
}
