"use client";

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImportWorkbook } from "@/components/ImportWorkbook";
import { BudgetYearPills } from "@/components/shell/BudgetYearPills";
import { PageHeader } from "@/components/shell/PageHeader";
import { MonthPanel } from "@/components/dashboard/MonthPanel";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { AddEntryBar } from "@/components/dashboard/AddEntryBar";
import { useBudgetGrid } from "@/hooks/useBudgetGrid";
import { useBudgetPeriod } from "@/context/BudgetPeriodContext";
import { useBudgetSync } from "@/context/BudgetSyncContext";
import { monthDetail } from "@/lib/budget-metrics";
import { categoryDeltas } from "@/lib/category-deltas";
import { MONTH_LABELS } from "@/lib/format";
import type { ImportResult } from "@/types/budget";

export default function DashboardPage() {
  const { year, setYear } = useBudgetPeriod();
  const { setPending, setReport } = useBudgetSync();
  const { data, isPending, isError, error, metrics, activeMonth } = useBudgetGrid();
  const queryClient = useQueryClient();

  const detail = useMemo(
    () => (data && activeMonth !== null ? monthDetail(data, activeMonth) : null),
    [data, activeMonth]
  );
  const deltas = useMemo(
    () => (data && activeMonth !== null ? categoryDeltas(data, activeMonth) : []),
    [data, activeMonth]
  );

  // Um import que falha a verificacao nao gravou nada. Saltar para esse ano
  // deixava o utilizador num ano vazio, a ler um relatorio sobre um ano que ja
  // nao esta a ver.
  function handleImported(result: ImportResult) {
    setReport(result);
    // O setYear ja larga o mes escolhido.
    if (result.allMatch) setYear(result.year);
  }

  // Ramos mutuamente exclusivos por construcao (early return), nao por
  // combinacoes de flags: uma falha no refetch em segundo plano (ex.: apos
  // importar um ficheiro) mantem os dados antigos em cache, por isso o erro
  // tem de ganhar ao grelha em vez de as duas aparecerem empilhadas.
  function renderContent() {
    // Elemento de largar reutilizado nos dois ramos de recuperacao. Fora do
    // caminho feliz: com a pasta a carregar sozinha, um quadrado permanente ao
    // lado do resumo era so ruido.
    const dropZone = (
      <ImportWorkbook
        year={year}
        variant="square"
        onImportStart={() => setReport(null)}
        onImported={handleImported}
      />
    );

    if (isPending) return <DashboardSkeleton />;

    // AddEntryBar acima de todos os ramos que se seguem: num ano com
    // categorias mas sem movimento -- o caso de Janeiro de qualquer ano -- o
    // utilizador tem de conseguir registar o primeiro lancamento do ano mesmo
    // assim. AddEntryBar ja se esconde sozinho sem categorias nenhumas (rows
    // vazio inclusive), por isso passar data?.rows tal e qual e seguro mesmo
    // nos ramos de erro e vazio.
    const bar = (
      <AddEntryBar
        year={year}
        rows={data?.rows ?? []}
        onWritten={() => {
          void queryClient.invalidateQueries({ queryKey: ["budget-grid", year] });
          // A reimportacao que a escrita faz tambem refez as parcelas; sem isto o
          // "What was bought" ficava a mostrar o mes de antes do lancamento.
          void queryClient.invalidateQueries({ queryKey: ["budget-parcels", year] });
        }}
        onPending={setPending}
      />
    );

    // Uma falha no carregamento nao pode deixar o utilizador sem forma de
    // importar -- a zona fica ao lado do erro, tal como no caminho feliz.
    if (isError) {
      return (
        <div className="space-y-6">
          {bar}
          <div className="flex flex-wrap items-start gap-6">
            {dropZone}
            <p className="text-destructive">
              Could not load the dashboard: {error?.message}
            </p>
          </div>
        </div>
      );
    }

    // Nada importado: sem linhas nao ha nem estrutura de categorias. A zona de
    // largar e o proprio estado vazio -- a mensagem "importa acima" apontava
    // para o componente que agora esta aqui.
    if (!data || data.rows.length === 0) {
      return (
        <div className="space-y-6">
          {bar}
          <ImportWorkbook
            year={year}
            onImportStart={() => setReport(null)}
            onImported={handleImported}
          />
        </div>
      );
    }

    // Ha categorias mas nenhum mes tem movimento (lastActiveMonth === null).
    // O backend devolve sectionTotals para qualquer seccao com categorias, por
    // isso este caso e real e nao deve pedir uma importacao que ja foi feita --
    // a "Full table" mostra a estrutura toda.
    if (activeMonth === null || !metrics || !detail) {
      return (
        <div className="space-y-6">
          {bar}
          <div className="flex flex-wrap items-start gap-6">
            {dropZone}
            <div className="min-w-0 flex-1 rounded-xl border bg-card p-8 text-center">
              <p className="font-medium">No movement in {year}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                The categories are imported, but no month has any amounts yet.
              </p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {bar}
        <MonthPanel
          detail={detail}
          monthLabel={MONTH_LABELS[detail.month]}
          averages={metrics.averages}
          deltas={deltas}
          year={year}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Budget">
        <BudgetYearPills />
      </PageHeader>

      {renderContent()}
    </div>
  );
}
