"use client";

import { useMemo, useState } from "react";
import axios from "axios";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { buttonVariants } from "@/components/ui/button";
import { fetchTags } from "@/services/ideas.service";
import { PageHeader } from "@/components/shell/PageHeader";
import { ValuesToggle } from "@/components/ValuesToggle";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchChart, fetchOverview, syncNow } from "@/services/t212.service";
import { PortfolioSummary } from "@/components/t212/PortfolioSummary";
import { SyncControl, SyncIssues } from "@/components/t212/SyncStatus";
import { PortfolioChart } from "@/components/t212/PortfolioChart";
import { HoldingsTable } from "@/components/t212/HoldingsTable";
import { DividendsPanel } from "@/components/t212/DividendsPanel";
import { ProjectionPanel } from "@/components/t212/ProjectionPanel";
import { RiskPanel } from "@/components/t212/RiskPanel";
import { OrdersTable } from "@/components/t212/OrdersTable";
import { CashFlowTable } from "@/components/t212/CashFlowTable";
import { NotConfigured } from "@/components/t212/NotConfigured";
import { leavingView } from "@/lib/leaving-view";
import { t212StageLabel } from "@/lib/t212-labels";

// O detalhe tecnico (mensagem crua do axios) vive so no title, nunca no
// texto visivel -- o resto da pagina evita erros crus de proposito.
//
// O tom separa "correu mal" de "ja esta a correr": um 409 do /t212/sync nao e
// uma falha, e a corrida anterior a dizer que ainda vai a meio. Pinta-lo de
// vermelho fazia o utilizador carregar outra vez a tentar resolver o que nao
// tem problema nenhum.
type SyncNotice = { tone: "error" | "info"; message: string; detail?: string };

/**
 * Cadencia com que a pagina re-le o espelho enquanto esta aberta. Um minuto
 * acompanha o intervalo de sincronizacao mais curto que faz sentido no
 * servidor; mais depressa era pedir ao espelho o que ele ainda nao tem.
 */
const LIVE_REFRESH_MS = 60_000;

// Duas colunas no ecra largo, uma por cima da outra no estreito.
const COLS = "grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";

export default function InvestmentsPage() {
  // Sem guarda de sessao aqui: a moldura so desenha as paginas com utilizador.
  const queryClient = useQueryClient();
  const [syncNotice, setSyncNotice] = useState<SyncNotice | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ["t212-overview"],
    queryFn: fetchOverview,
    // O servidor sincroniza sozinho no intervalo configurado; sem isto a
    // pagina so via o resultado num F5. So com o separador visivel -- o
    // React Query nao dispara em segundo plano por omissao -- e so quando ha
    // chave, porque sem ela nao ha nada novo para ir buscar.
    refetchInterval: (query) =>
      query.state.data?.configured ? LIVE_REFRESH_MS : false,
  });

  // So arranca depois de o overview confirmar "configured": sem chave a rota
  // do grafico responde 503, e a pagina mostraria um erro em vez do painel
  // de configuracao.
  const chart = useQuery({
    queryKey: ["t212-chart"],
    queryFn: fetchChart,
    enabled: Boolean(data?.configured),
    // O ponto de hoje do grafico e reescrito a cada sincronizacao.
    refetchInterval: LIVE_REFRESH_MS,
  });

  // A mesma chave da pagina Ideas: marcar uma posicao de saida la muda aqui o
  // Risk checks.
  const tags = useQuery({ queryKey: ["ideas-tags"], queryFn: fetchTags });
  const risk = useMemo(() => leavingView(tags.data, tags.isError), [tags.data, tags.isError]);

  // As ordens e os dividendos so trazem o ticker; o nome e a moeda estao na
  // posicao em carteira.
  const held = useMemo(
    () => new Map((data?.holdings ?? []).map((h) => [h.ticker, h])),
    [data?.holdings]
  );
  const names = useMemo(
    () => new Map([...held].filter(([, h]) => h.name).map(([ticker, h]) => [ticker, h.name])),
    [held]
  );

  const sync = useMutation({
    mutationFn: syncNow,
    onSuccess: (report) => {
      const failed = report.stages.filter((s) => !s.ok);
      // O `deleted` da etapa da ponte era calculado, tipado, e nunca mostrado.
      // O caso que o motivou -- importar uma folha nova, o corte avancar, e o
      // sync seguinte apagar dezenas de linhas do orcamento -- e visivel na
      // grelha e so aqui e que ha contexto para o explicar.
      const removed = report.stages.find((s) => s.kind === "bridge")?.deleted ?? 0;

      const lines: string[] = [];
      if (failed.length) {
        lines.push(
          `Stages with errors: ${failed.map((s) => t212StageLabel(s.kind)).join(", ")}`
        );
      }
      if (removed > 0) {
        lines.push(
          removed === 1
            ? "1 broker movement left the budget grid: the spreadsheet already covers that month and now represents it."
            : `${removed} broker movements left the budget grid: the spreadsheet already covers those months and now represents them.`
        );
      }

      setSyncNotice(
        lines.length
          ? { tone: failed.length ? "error" : "info", message: lines.join(" ") }
          : null
      );
      // Tudo o que a pagina mostra vem do espelho, portanto tudo re-le -- as
      // cinco chaves, nao so as duas do topo. Os dividendos, as ordens e a caixa
      // eram as tabelas que o primeiro backfill enche, e ficavam vazias depois
      // de sincronizar sem nada a sugerir um refrescamento.
      //
      // As tres ultimas chaves levam parametros a seguir (ano, filtros, pagina).
      // O React Query faz correspondencia por prefixo, portanto a primeira
      // parte da chave chega para invalidar todas as paginas e filtros.
      for (const key of [
        "t212-overview",
        "t212-chart",
        "t212-dividends",
        "t212-orders",
        "t212-cashflows",
      ]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (err: unknown) => {
      // 409 nao e erro: o servidor recusou porque ja ha uma corrida a decorrer
      // -- o agendador arranca uma ao abrir a app, e o botao apanha-a a meio.
      // O limite de pedidos da T212 e por conta, portanto correr duas ao mesmo
      // tempo era pior do que esperar.
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setSyncNotice({
          tone: "info",
          message:
            "A sync is already running. The numbers will update once it finishes.",
        });
        return;
      }

      // A mensagem do axios ("Request failed with status code 500") nao diz o
      // que fazer a seguir. O detalhe tecnico fica na consola e no title.
      console.error("t212 sync failed", err);
      setSyncNotice({
        tone: "error",
        message: "The sync never ran: the server did not respond as expected.",
        detail: err instanceof Error ? err.message : undefined,
      });
    },
  });

  if (isPending) {
    return (
      <div className="space-y-6">
        <PageHeader title="Investments" />
        {/* A forma da pagina: resumo, grafico e dividendos, projecao e risco,
            carteira e caixa. */}
        <div className="space-y-6" aria-hidden="true">
          <Skeleton className="h-32 w-full rounded-xl" />
          <div className={COLS}>
            <Skeleton className="h-[30rem] w-full rounded-xl" />
            <Skeleton className="h-[30rem] w-full rounded-xl" />
          </div>
          <div className={COLS}>
            <Skeleton className="h-[34rem] w-full rounded-xl" />
            <Skeleton className="h-[34rem] w-full rounded-xl" />
          </div>
          <div className={COLS}>
            <Skeleton className="h-96 w-full rounded-xl" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        </div>
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Investments" />
        <p className="text-sm text-destructive">Could not load the investments.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Investments">
        {data.configured && (
          <SyncControl
            status={data.status}
            onSync={() => sync.mutate()}
            syncing={sync.isPending}
          />
        )}
        {data.configured && (
          <Link href="/ideas" className={buttonVariants({ variant: "outline" })}>
            Ideas
          </Link>
        )}
        <ValuesToggle />
      </PageHeader>

      {!data.configured ? (
        <NotConfigured />
      ) : (
        <>
          {/* No topo, ao pe do botao que os provoca: no fundo da pagina
              ninguem via a resposta ao "Sync now". */}
          <SyncIssues status={data.status} />
          {syncNotice ? (
            <p
              role="status"
              className={
                syncNotice.tone === "error"
                  ? "text-sm text-destructive"
                  : "text-sm text-muted-foreground"
              }
              title={syncNotice.detail}
            >
              {syncNotice.message}
            </p>
          ) : null}

          <PortfolioSummary snapshot={data.snapshot} />

          <div className={COLS}>
            <PortfolioChart points={chart.data ?? []} />
            <DividendsPanel names={names} />
          </div>

          {/* O passado em cima, o que pode vir e o que pesa hoje logo abaixo. */}
          <div className={COLS}>
            <ProjectionPanel points={chart.data ?? []} snapshot={data.snapshot} />
            {risk.state === "pending" ? (
              <Skeleton className="h-[34rem] w-full rounded-xl" />
            ) : (
              <RiskPanel
                holdings={data.holdings}
                snapshot={data.snapshot}
                points={chart.data ?? []}
                leaving={risk.leaving}
                leavingUnknown={risk.state === "error"}
              />
            )}
          </div>

          <div className={COLS}>
            <HoldingsTable holdings={data.holdings} />
            <CashFlowTable />
          </div>

          <OrdersTable holdings={held} />

          {data.cutoff ? (
            <p className="text-xs text-muted-foreground">
              Movements before {data.cutoff} show up here but do not enter the
              budget grid — in those months the spreadsheet already represents
              them.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
