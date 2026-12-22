"use client";

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImportWorkbook } from "@/components/ImportWorkbook";
import { BudgetYearPills } from "@/components/shell/BudgetYearPills";
import { PageHeader } from "@/components/shell/PageHeader";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { AddEntryBar } from "@/components/dashboard/AddEntryBar";
import { MonthStrip } from "@/components/dashboard/MonthStrip";
import { LeftOverCard } from "@/components/dashboard/LeftOverCard";
import { GroupRows } from "@/components/dashboard/GroupRows";
import { CategoryDeltas } from "@/components/dashboard/CategoryDeltas";
import { MonthPurchases } from "@/components/dashboard/MonthPurchases";
import { InvestmentsOverview } from "@/components/dashboard/InvestmentsOverview";
import { useBudgetGrid } from "@/hooks/useBudgetGrid";
import { useBudgetPeriod } from "@/context/BudgetPeriodContext";
import { useBudgetSync } from "@/context/BudgetSyncContext";
import { monthDetail } from "@/lib/budget-metrics";
import { categoryDeltas } from "@/lib/category-deltas";
import { monthStrip } from "@/lib/month-strip";
import { stepMonth } from "@/lib/month-nav";
import { MONTH_NAMES } from "@/lib/format";
import type { ImportResult } from "@/types/budget";

const CARD = "flex flex-col gap-4 rounded-xl border bg-card p-5";
const CARD_TITLE = "text-base font-semibold";

// As duas colunas da pagina. As chaves existem para o painel de registo manter
// o estado entre ramos -- ver o withPanel la em baixo.
const COLS = "cols";
const MAIN = "main";
const SIDE = "side";
// Sem items-start: as duas colunas ficam a mesma altura, e o ultimo cartao da
// mais curta estica ate ao fundo em vez de deixar um buraco.
const COLS_CLASS = "flex flex-wrap gap-6";
const MAIN_CLASS = "flex min-w-0 flex-[2_1_480px] flex-col gap-6";
const SIDE_CLASS = "flex min-w-0 flex-[1_1_300px] flex-col gap-6";

export default function DashboardPage() {
  const { year, setYear, setSelectedMonth } = useBudgetPeriod();
  const { setPending, setReport } = useBudgetSync();
  const { data, isPending, isError, error, metrics, activeMonth, remaining } =
    useBudgetGrid();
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

    // Os ramos de recuperacao usam as mesmas duas colunas do caminho feliz, com
    // as mesmas chaves (COLS, MAIN, SIDE). Nao e so arrumacao: e o que faz o
    // React tratar o painel de registo como o mesmo componente quando a pagina
    // troca de ramo. Sem isto, o primeiro lancamento de um ano vazio -- que
    // faz a pagina passar de "No movement" para o caminho feliz -- ou uma
    // falha num refetch a meio de escrever desmontavam o painel e apagavam o
    // que la estava.
    const withPanel = (main: React.ReactNode) => (
      <div className="space-y-6">
        <div key={COLS} className={COLS_CLASS}>
          <div key={MAIN} className={MAIN_CLASS}>
            {main}
          </div>
          <div key={SIDE} className={SIDE_CLASS}>
            {bar}
          </div>
        </div>
      </div>
    );

    // Uma falha no carregamento nao pode deixar o utilizador sem forma de
    // importar -- a zona fica ao lado do erro, tal como no caminho feliz.
    if (isError) {
      return withPanel(
        <div className="flex flex-wrap items-start gap-6">
          {dropZone}
          <p className="text-destructive">
            Could not load the dashboard: {error?.message}
          </p>
        </div>
      );
    }

    // Nada importado: sem linhas nao ha nem estrutura de categorias. A zona de
    // largar e o proprio estado vazio -- a mensagem "importa acima" apontava
    // para o componente que agora esta aqui.
    if (!data || data.rows.length === 0) {
      return withPanel(
        <ImportWorkbook
          year={year}
          onImportStart={() => setReport(null)}
          onImported={handleImported}
        />
      );
    }

    // Ha categorias mas nenhum mes tem movimento (lastActiveMonth === null).
    // O backend devolve sectionTotals para qualquer seccao com categorias, por
    // isso este caso e real e nao deve pedir uma importacao que ja foi feita --
    // a "Full table" mostra a estrutura toda.
    if (activeMonth === null || !metrics || !detail) {
      return withPanel(
        <div className="flex flex-wrap items-start gap-6">
          {dropZone}
          <div className="min-w-0 flex-1 rounded-xl border bg-card p-8 text-center">
            <p className="font-medium">No movement in {year}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              The categories are imported, but no month has any amounts yet.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <MonthStrip
          bars={monthStrip(metrics.months, 30)}
          selectedMonth={activeMonth}
          onSelect={setSelectedMonth}
        />

        {/* Duas colunas que empilham sozinhas: a da esquerda diz como foi o
            mes, a da direita e onde se mexe. flex-wrap e nao grid com
            breakpoint, porque a largura util depende da barra lateral e nao
            so da janela. */}
        <div key={COLS} className={COLS_CLASS}>
          <div key={MAIN} className={MAIN_CLASS}>
            <LeftOverCard
              detail={detail}
              averages={metrics.averages}
              remaining={remaining?.[detail.month] ?? null}
            />

            <section className={CARD}>
              <h2 className={CARD_TITLE}>Where it went</h2>
              <GroupRows
                byGroup={detail.byGroup}
                emptyMessage="No expenses this month"
              />
            </section>

            <section className={CARD}>
              <h2 className={CARD_TITLE}>Unusual this month</h2>
              <CategoryDeltas deltas={deltas} />
            </section>
          </div>

          <div key={SIDE} className={SIDE_CLASS}>
            {bar}
            {/* Os numeros deste cartao sao da carteira inteira e nao do mes em
                foco -- e o unico bloco desta pagina que nao muda quando se
                troca de mes. */}
            <InvestmentsOverview />
          </div>
        </div>

        {/* Largura toda e nao numa das colunas: as etiquetas sao texto livre
            do utilizador e nao cabem numa meia coluna. */}
        <MonthPurchases
          year={year}
          month={detail.month + 1}
          monthLabel={MONTH_NAMES[detail.month]}
          // O mesmo byGroup que alimenta o "Where it went": e dai que os
          // cards herdam a cor de cada grupo.
          byGroup={detail.byGroup}
        />
      </div>
    );
  }

  const prev = stepMonth(activeMonth, -1);
  const next = stepMonth(activeMonth, 1);

  return (
    <div className="space-y-6">
      <PageHeader
        // Sem mes em foco -- ano vazio ou ainda a carregar -- o titulo nao
        // pode inventar um.
        title={activeMonth === null ? "Budget" : MONTH_NAMES[activeMonth]}
        subtitle={activeMonth === null ? undefined : String(year)}>
        {activeMonth !== null && (
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous month"
              disabled={prev === null}
              onClick={() => setSelectedMonth(prev)}
              className="size-10">
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next month"
              disabled={next === null}
              onClick={() => setSelectedMonth(next)}
              className="size-10">
              <ChevronRightIcon />
            </Button>
          </div>
        )}
        <BudgetYearPills />
      </PageHeader>

      {renderContent()}
    </div>
  );
}
