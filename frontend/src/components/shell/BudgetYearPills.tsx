"use client";

import { YearPills } from "@/components/YearPills";
import { useBudgetPeriod } from "@/context/BudgetPeriodContext";
import { useBudgetSync } from "@/context/BudgetSyncContext";

/**
 * O selector de ano das paginas do orcamento, ja ligado ao ano em foco.
 * As tres paginas trocam de ano da mesma maneira, e a regra do relatorio tem
 * de valer em todas.
 */
export function BudgetYearPills() {
  const { year, setYear } = useBudgetPeriod();
  const { setReport } = useBudgetSync();

  return (
    <YearPills
      year={year}
      onSelect={(y) => {
        setYear(y);
        // O relatorio nao tem ano nenhum escrito no ecra -- navegar para
        // outro ano sem o limpar deixava-o a descrever, em silencio, um
        // ano que ja nao esta a ser visto.
        setReport(null);
      }}
    />
  );
}
