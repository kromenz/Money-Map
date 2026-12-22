"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/shell/PageHeader";
import { ValuesToggle } from "@/components/ValuesToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { NotConfigured } from "@/components/t212/NotConfigured";
import { DiagnosisPanel } from "@/components/ideas/DiagnosisPanel";
import { IdeaCard } from "@/components/ideas/IdeaCard";
import { PositionsTags } from "@/components/ideas/PositionsTags";
import { ReportHistory, reportDate } from "@/components/ideas/ReportHistory";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { HIDDEN, formatEur } from "@/lib/format";
import { ideaErrorMessage } from "@/lib/ideas-messages";
import { diagnose } from "@/lib/portfolio-diagnosis";
import {
  IdeasRequestError,
  autoFillSectors,
  classifySectors,
  fetchReport,
  fetchReports,
  fetchTags,
  generateIdeas,
  saveReport,
  type ReportSummary,
} from "@/services/ideas.service";
import { fetchOverview } from "@/services/t212.service";
import type { HoldingTag, IdeaReport } from "@/types/ideas";
import type { Holding } from "@/types/t212";

type Run = { amount: number; holdings: Holding[]; tags: HoldingTag[]; signal: AbortSignal };

export default function IdeasPage() {
  const queryClient = useQueryClient();
  const hidden = useHiddenValues();
  const [amountText, setAmountText] = useState("1000");
  // O relatorio aberto a partir do historico; null e o mais recente.
  const [picked, setPicked] = useState<string | null>(null);
  // Um relatorio gerado que a API nao guardou: mostra-se na mesma.
  const [unsaved, setUnsaved] = useState<IdeaReport | null>(null);

  // Sair da pagina aborta o pedido, e isso mata o processo no servidor.
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  // As mesmas chaves da Investments: partilham a cache.
  const overview = useQuery({ queryKey: ["t212-overview"], queryFn: fetchOverview });
  const tags = useQuery({ queryKey: ["ideas-tags"], queryFn: fetchTags });
  const reports = useQuery({ queryKey: ["ideas-reports"], queryFn: fetchReports });

  const latestId = reports.data?.[0]?.id ?? null;
  const shownId = unsaved ? null : (picked ?? latestId);
  const opened = useQuery({
    queryKey: ["ideas-report", shownId],
    queryFn: () => fetchReport(shownId!),
    enabled: shownId !== null,
  });
  const report = unsaved ?? opened.data ?? null;

  const holdings = overview.data?.holdings;
  const live = useMemo(
    () => (holdings && tags.data ? diagnose(holdings, tags.data) : null),
    [holdings, tags.data]
  );

  const generate = useMutation({
    mutationFn: async ({ amount, holdings, tags, signal }: Run) => {
      const { ideas, sectors } = await generateIdeas(amount, signal);

      // Guardar os setores propostos e voltar a ler as marcas antes do
      // diagnostico. Se falhar, o relatorio nao se perde: segue com as que havia.
      let fresh = tags;
      try {
        await autoFillSectors(sectors);
        fresh = await fetchTags();
        queryClient.setQueryData(["ideas-tags"], fresh);
      } catch (err) {
        console.error("ideas: sectors not saved", err);
      }

      const body = { amount, diagnosis: diagnose(holdings, fresh), ideas };
      try {
        const saved = await saveReport(body);
        queryClient.setQueryData(["ideas-report", saved.id], saved);
        queryClient.setQueryData<ReportSummary[]>(["ideas-reports"], (old = []) => [
          { id: saved.id, createdAt: saved.createdAt, amount: saved.amount },
          ...old,
        ]);
        return null;
      } catch (err) {
        console.error("ideas: report not saved", err);
        const createdAt = new Date().toISOString();
        return { ...body, id: "", createdAt, amount: amount.toFixed(2) };
      }
    },
    onSuccess: (notSaved) => {
      setUnsaved(notSaved);
      setPicked(null);
    },
  });

  // Os setores em falta pedem-se sozinhos, sem relatorio: o setor e da acao e
  // nao devia depender de se ter gerado ideias. O autoFill so preenche os
  // vazios, por isso uma escolha feita entretanto nunca e pisada.
  const classify = useMutation({
    mutationFn: async (signal: AbortSignal) => {
      const { sectors } = await classifySectors(signal);
      if (sectors.length === 0) return;
      queryClient.setQueryData(["ideas-tags"], await autoFillSectors(sectors));
    },
  });
  const classifying = useRef<AbortController | null>(null);
  useEffect(() => () => classifying.current?.abort(), []);

  const missingSectors = useMemo(() => {
    if (!holdings || !tags.data) return 0;
    const sectorOf = new Map(tags.data.map((t) => [t.ticker, t.sector]));
    return holdings.filter((h) => !sectorOf.get(h.ticker)).length;
  }, [holdings, tags.data]);

  const startClassify = () => {
    classifying.current = new AbortController();
    classify.mutate(classifying.current.signal);
  };
  // Uma vez por visita: se falhar, fica o botao para tentar outra vez, em vez
  // de a pagina insistir sozinha e gastar o plano em silencio.
  const triedClassify = useRef(false);
  useEffect(() => {
    if (triedClassify.current || missingSectors === 0 || generate.isPending) return;
    triedClassify.current = true;
    startClassify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingSectors]);

  const amount = Number(amountText);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= 1_000_000;
  // Os dois pedidos usam o mesmo processo, um de cada vez.
  const ready =
    Boolean(overview.data?.configured && tags.data) && validAmount && !classify.isPending;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || generate.isPending) return;
    running.current = new AbortController();
    generate.mutate({
      amount,
      holdings: overview.data!.holdings,
      tags: tags.data!,
      signal: running.current.signal,
    });
  };

  // Um pedido abortado foi o utilizador a sair: nao e um erro a mostrar.
  const failure =
    generate.isError && !generate.variables.signal.aborted
      ? ideaErrorMessage(
          generate.error instanceof IdeasRequestError ? generate.error.code : "failed"
        )
      : null;

  if (overview.isPending || tags.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader title="Ideas" />
        <div className="space-y-6" aria-hidden="true">
          <Skeleton className="h-96 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  if (!overview.data || !tags.data || !live) {
    return (
      <div className="space-y-6">
        <PageHeader title="Ideas" />
        <p className="text-sm text-destructive">Could not load the portfolio.</p>
      </div>
    );
  }

  const configured = overview.data.configured;
  // So um relatorio antigo leva o diagnostico da altura; o ultimo le-se ao
  // lado do de hoje, no topo.
  const isEarlier = !unsaved && picked !== null && picked !== latestId;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Ideas">
        {configured && (
          <form onSubmit={submit} className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Input
                // Um campo "number" nao mostra a mascara: passa a texto.
                type={hidden ? "text" : "number"}
                inputMode="numeric"
                min={1}
                max={1_000_000}
                step={1}
                value={hidden ? HIDDEN : amountText}
                readOnly={hidden}
                disabled={generate.isPending}
                onChange={(e) => setAmountText(e.target.value)}
                aria-label="Amount to invest in euros"
                className="w-28 text-right tabular-nums"
              />
              EUR
            </label>
            <Button type="submit" disabled={!ready || generate.isPending}>
              Generate
            </Button>
          </form>
        )}
        <ValuesToggle />
      </PageHeader>

      {!configured ? (
        <NotConfigured />
      ) : (
        <>
          {generate.isPending && (
            <p role="status" className="text-sm text-muted-foreground">
              Researching… this takes a few minutes. Keep this page open.
            </p>
          )}
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}

          {classify.isPending && (
            <p role="status" className="text-sm text-muted-foreground">
              Working out the sector of {missingSectors}{" "}
              {missingSectors === 1 ? "position" : "positions"}… this takes about a minute.
            </p>
          )}
          {classify.isError && !classify.variables.aborted && (
            <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
              The sectors could not be filled in automatically.
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={generate.isPending}
                onClick={startClassify}>
                Try again
              </Button>
            </p>
          )}

          {/* As posicoes ao lado e o resto em coluna: o diagnostico e curto, e
              numa grelha de duas filas ficava com meio ecra vazio. */}
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-6">
              <DiagnosisPanel diagnosis={live} />

          {reports.isError && (
            <p className="text-sm text-destructive">Could not load the earlier reports.</p>
          )}
          {shownId !== null && opened.isError && (
            <p className="text-sm text-destructive">Could not load this report.</p>
          )}
          {shownId !== null && opened.isPending && (
            <Skeleton className="h-64 w-full rounded-xl" />
          )}
          {reports.data?.length === 0 && !unsaved && !generate.isPending && (
            <form
              onSubmit={submit}
              className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center">
              <h2 className="text-base font-semibold">No ideas yet</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Generate a report to get three to five long-term buying ideas for this
                portfolio, each with its sources. It takes a minute or two.
              </p>
              <Button type="submit" disabled={!ready}>
                Generate ideas for{" "}
                <span className="tabular-nums">
                  {validAmount ? formatEur(amount, hidden) : "…"}
                </span>
              </Button>
            </form>
          )}

          {report && (
            <>
              {unsaved && (
                <p role="alert" className="text-sm text-destructive">
                  This report could not be saved. It will be gone when you leave the page.
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                Generated {reportDate(report.createdAt)} for{" "}
                <span className="tabular-nums">{formatEur(Number(report.amount), hidden)}</span>
              </p>
              {isEarlier && (
                <DiagnosisPanel
                  title="Where the portfolio leaned then"
                  diagnosis={report.diagnosis}
                />
              )}
              {report.ideas.map((idea, i) => (
                <IdeaCard key={i} idea={idea} position={i + 1} />
              ))}
            </>
          )}

          <ReportHistory
            reports={reports.data ?? []}
            shownId={shownId}
            onOpen={(id) => {
              setUnsaved(null);
              setPicked(id);
            }}
          />
            </div>

            {/* Mudar as marcas a meio deixava o diagnostico guardado diferente do
                pedido com que as ideias foram escritas. */}
            <PositionsTags
              holdings={overview.data.holdings}
              tags={tags.data}
              disabled={generate.isPending || classify.isPending}
            />
          </div>
        </>
      )}

      <footer className="border-t pt-4 text-xs text-muted-foreground">
        Ideas to study, not advice. The app never places orders.
      </footer>
    </div>
  );
}
