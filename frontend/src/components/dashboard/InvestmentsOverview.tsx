"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { fetchChart, fetchOverview } from "@/services/t212.service";
import { chartData, tickerSymbol, withWeights } from "@/lib/t212-metrics";

// Quantas posicoes o cartao mostra: as que cabem sem o tornar mais alto do que
// a coluna do lado.
const LARGEST = 5;
import { formatEur, formatPercent } from "@/lib/format";
import { useHiddenValues } from "@/context/HiddenValuesContext";

const config = {
  marketValue: { label: "Market value", color: "var(--chart-income)" },
} satisfies ChartConfig;

/**
 * O resumo da corretora na pagina do orcamento. O detalhe continua em
 * /investments -- isto e so o suficiente para nao ter de la ir para saber como
 * esta.
 *
 * Reutiliza as chaves "t212-overview" e "t212-chart": e a mesma cache que a
 * pagina de detalhe usa, portanto abrir uma depois da outra nao repete pedidos
 * nem pode mostrar dois totais diferentes.
 *
 * Nao ha estado de erro nem de carregamento. A corretora e um extra desta
 * pagina: uma falha do /t212/overview nao pode encher o orcamento de avisos
 * sobre um assunto que nao e o dele. Quando nao ha resposta, nao ha cartao --
 * a ligacao "Investments" do cabecalho continua la para quem quiser ir ver.
 */
export function InvestmentsOverview() {
  const hidden = useHiddenValues();
  const overview = useQuery({ queryKey: ["t212-overview"], queryFn: fetchOverview });

  const configured = Boolean(overview.data?.configured);
  const chart = useQuery({
    queryKey: ["t212-chart"],
    queryFn: fetchChart,
    enabled: configured,
  });

  // Um ponto so nao desenha nada visivel -- uma linha precisa de dois. Ate la
  // o cartao mostra os numeros sem grafico em vez de uma faixa vazia.
  const spark = useMemo(() => {
    const points = chartData(chart.data ?? []);
    const measured = points.filter((p) => p.marketValue !== null);
    return measured.length >= 2 ? points : [];
  }, [chart.data]);

  const holdings = overview.data?.holdings;
  const largest = useMemo(
    () =>
      withWeights(holdings ?? [])
        .sort((a, b) => b.weight - a.weight)
        .slice(0, LARGEST),
    [holdings]
  );
  const positions = holdings?.length ?? 0;

  const snapshot = overview.data?.snapshot;
  if (!configured || !snapshot) return null;

  const total = Number(snapshot.totalValue);
  const cash = Number(snapshot.cash);
  const invested = Number(snapshot.invested);
  const unrealized = Number(snapshot.unrealizedPl);
  // Sobre o custo das posicoes que ainda estao abertas, que e o que o
  // unrealizedPl mede. Dividir pelo totalValue metia a caixa no denominador e
  // diluia o retorno de quem tem dinheiro parado.
  const ret = invested === 0 ? null : unrealized / invested;
  const up = unrealized >= 0;

  return (
    <Link
      href="/investments"
      // flex-1: e o ultimo cartao da coluna da direita e estica ate ao fundo da
      // da esquerda. Sem isto a coluna acabava mais cedo e ficava um buraco por
      // baixo -- as duas colunas de uma fila acabam sempre a mesma altura.
      className="group flex flex-1 flex-col rounded-xl border bg-card p-5 outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-semibold">Investments</h2>
        <span className="text-sm text-muted-foreground group-hover:text-foreground">
          View details →
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-8 gap-y-3">
        <div className="flex flex-col">
          <span className="text-sm text-muted-foreground">Total</span>
          <span className="text-xl font-semibold tabular-nums">
            {formatEur(total, hidden)}
          </span>
        </div>

        <div className="flex flex-col">
          <span className="text-sm text-muted-foreground">Unrealized P/L</span>
          <span
            className={
              up
                ? "text-xl font-semibold tabular-nums text-chart-income"
                : "text-xl font-semibold tabular-nums text-chart-expenses"
            }>
            {up ? "+" : ""}
            {formatEur(unrealized, hidden)}
            {ret === null ? "" : ` (${up ? "+" : ""}${formatPercent(ret)})`}
          </span>
        </div>

        <div className="flex flex-col">
          <span className="text-sm text-muted-foreground">Cash</span>
          <span className="text-xl font-semibold tabular-nums">
            {formatEur(cash, hidden)}
          </span>
        </div>
      </div>

      {spark.length > 0 && (
        <ChartContainer config={config} className="mt-3 h-24 w-full">
          <AreaChart data={spark} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="spark-market" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-marketValue)" stopOpacity={0.4} />
                <stop offset="100%" stopColor="var(--color-marketValue)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {/* connectNulls a false pelo mesmo motivo do grafico grande: um dia
                sem snapshot e um dia em que a app nao correu, e ligar os pontos
                por cima desenhava uma medicao que nunca existiu. */}
            <Area
              type="monotone"
              dataKey="marketValue"
              stroke="var(--color-marketValue)"
              strokeWidth={2}
              fill="url(#spark-market)"
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
          </AreaChart>
        </ChartContainer>
      )}

      {/* O cartao estica ate ao fundo da coluna, e so com o grafico esticado
          ficava uma mancha sem nada para ler. As maiores posicoes sao o que se
          quer saber a seguir ao total, e ocupam o espaco que sobra. */}
      {largest.length > 0 && (
        <div className="mt-4 flex flex-1 flex-col border-t pt-3">
          <div className="flex items-baseline justify-between text-sm text-muted-foreground">
            <span>Largest positions</span>
            <span className="tabular-nums">
              {positions} {positions === 1 ? "instrument" : "instruments"}
            </span>
          </div>
          <ul className="mt-2 flex flex-1 flex-col justify-around gap-2">
            {largest.map((h) => (
              <li key={h.ticker} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">
                    {h.name || tickerSymbol(h.ticker)}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatPercent(h.weight)}
                  </span>
                </div>
                <div className="h-1 rounded-full bg-muted">
                  <div
                    className="h-1 rounded-full bg-chart-income"
                    style={{ width: `${Math.min(100, h.weight * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Link>
  );
}
