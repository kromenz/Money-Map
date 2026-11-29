"use client";

import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchGrid } from "@/services/budget.service";
import { fetchRemaining } from "@/services/remaining.service";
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

  // O saldo que a folha arrasta de mes para mes. A chave comeca por
  // "budget-grid" de proposito: tudo o que invalida a grelha (um lancamento,
  // um import, o varrimento) invalida por prefixo e leva isto atras, sem ser
  // preciso lembrar-se de mais uma chave em cada sitio.
  //
  // So depois de a grelha responder, pelo mesmo motivo da cadeia de arranque:
  // esse pedido ja passou pelo interceptor que renova o token.
  const remainingQuery = useQuery({
    queryKey: ["budget-grid", year, "remaining"],
    queryFn: () => fetchRemaining(year),
    enabled: Boolean(data),
  });

  const metrics = useMemo(() => (data ? yearMetrics(data) : null), [data]);
  const activeMonth = selectedMonth ?? metrics?.lastActiveMonth ?? null;

  // null = a folha nao tem a linha, ou ainda nao respondeu. Um erro aqui cai
  // no mesmo sitio: quem desenha volta a conta do proprio mes.
  const remaining = remainingQuery.data?.months ?? null;

  return { data, isPending, isError, error, metrics, activeMonth, remaining };
}
