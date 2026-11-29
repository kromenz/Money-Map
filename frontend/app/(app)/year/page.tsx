"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shell/PageHeader";
import { BudgetYearPills } from "@/components/shell/BudgetYearPills";
import { Skeleton } from "@/components/ui/skeleton";
import { YearSummary } from "@/components/dashboard/YearSummary";
import { CashflowChart } from "@/components/dashboard/CashflowChart";
import { GroupComposition } from "@/components/dashboard/GroupComposition";
import { useBudgetGrid } from "@/hooks/useBudgetGrid";
import { useBudgetPeriod } from "@/context/BudgetPeriodContext";
import { yearGroups } from "@/lib/year-comparison";

/** O estado sem nada para desenhar, com o caminho de volta para o mes. */
function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border bg-card p-8 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {body}{" "}
        <Link href="/dashboard" className="font-medium text-foreground underline-offset-4 hover:underline">
          Go to this month
        </Link>
      </p>
    </div>
  );
}

export default function YearPage() {
  const router = useRouter();
  const { year, setSelectedMonth } = useBudgetPeriod();
  const { data, isPending, isError, error, metrics, activeMonth, remaining } =
    useBudgetGrid();
  const groups = useMemo(() => (data ? yearGroups(data) : []), [data]);

  function renderContent() {
    if (isPending) {
      // A forma do que carrega a seguir: resumo, grafico, composicao.
      return (
        <div className="space-y-6">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      );
    }
    if (isError) {
      return <p className="text-destructive">Could not load the year: {error?.message}</p>;
    }
    if (!data || data.rows.length === 0) {
      return (
        <Empty
          title="Nothing imported yet"
          body="Import a workbook and the year shows up here."
        />
      );
    }
    if (activeMonth === null || !metrics) {
      return (
        <Empty
          title={`No movement in ${year}`}
          body="The categories are imported, but no month has any amounts yet."
        />
      );
    }

    return (
      <div className="space-y-6">
        <YearSummary
          metrics={metrics}
          year={year}
          // O saldo do ultimo mes com movimento, e nao o do mes em foco: o
          // resumo e do ano, e nao pode mudar por se ter clicado num mes.
          remaining={
            metrics.lastActiveMonth === null
              ? null
              : (remaining?.[metrics.lastActiveMonth] ?? null)
          }
        />

        <div className="rounded-xl border bg-card p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">Month by month</h2>
            <p className="text-sm text-muted-foreground">
              Pick a month to see it in detail
            </p>
          </div>
          <CashflowChart
            months={metrics.months}
            averages={metrics.averages}
            selectedMonth={activeMonth}
            // Escolher um mes aqui e pedir para o ver: o detalhe do mes vive
            // noutra pagina, e ficar nesta so mudava a barra realcada.
            onSelectMonth={(month) => {
              setSelectedMonth(month);
              router.push("/dashboard");
            }}
          />
        </div>

        <div className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 text-base font-semibold">Where it went this year</h2>
          <GroupComposition byGroup={groups} emptyMessage="No expenses this year" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Year">
        <BudgetYearPills />
      </PageHeader>
      {renderContent()}
    </div>
  );
}
