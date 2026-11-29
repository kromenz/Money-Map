"use client";

import { PageHeader } from "@/components/shell/PageHeader";
import { BudgetYearPills } from "@/components/shell/BudgetYearPills";
import { BudgetGrid } from "@/components/BudgetGrid";
import { useBudgetGrid } from "@/hooks/useBudgetGrid";
import { useBudgetPeriod } from "@/context/BudgetPeriodContext";

/**
 * A grelha completa numa pagina so sua. Tem 14 colunas (categoria + 12 meses +
 * ano) e precisa da largura toda -- dentro do dashboard obrigava a pagina
 * inteira a ser larga de mais para tudo o resto.
 */
export default function TablePage() {
  const { year } = useBudgetPeriod();
  // A grelha faz o seu proprio pedido; este e para saber o mes em foco e para
  // a cadeia de arranque correr tambem a quem entra por aqui. E a mesma
  // queryKey, portanto um pedido so.
  const { activeMonth } = useBudgetGrid();

  return (
    <div className="space-y-6">
      <PageHeader title="Full table">
        <BudgetYearPills />
      </PageHeader>
      {/* O mes em foco fica destacado tambem na grelha, para as duas vistas
          nao contarem historias separadas. */}
      <BudgetGrid year={year} selectedMonth={activeMonth} />
    </div>
  );
}
