"use client";

import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchGrid } from "@/services/budget.service";
import { yearMetrics } from "@/lib/budget-metrics";
import { useBudgetPeriod } from "@/context/BudgetPeriodContext";
import { useBudgetSync } from "@/context/BudgetSyncContext";

/**
 * A grelha do ano em foco, para as paginas do orcamento.
 *
 * E tambem o que dispara a cadeia de arranque: a primeira pagina a receber a
 * grelha chama o start(), e o trinco que vive no BudgetSyncProvider garante
 * que as seguintes nao a repetem.
 */
export function useBudgetGrid() {
  const { year, selectedMonth } = useBudgetPeriod();
  const { start } = useBudgetSync();

  // isPending cobre pending+fetching, pending+paused (offline) e
  // pending+disabled -- qualquer estado sem dados ainda, nao so "a carregar".
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["budget-grid", year],
    queryFn: () => fetchGrid(year),
  });

  useEffect(() => {
    if (data) start();
  }, [data, start]);

  const metrics = useMemo(() => (data ? yearMetrics(data) : null), [data]);
  const activeMonth = selectedMonth ?? metrics?.lastActiveMonth ?? null;

  return { data, isPending, isError, error, metrics, activeMonth };
}
