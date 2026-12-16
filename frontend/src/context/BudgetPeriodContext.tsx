"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

type BudgetPeriodCtx = {
  year: number;
  /**
   * null significa "usa o predefinido" -- o ultimo mes com movimento. Guardar
   * um indice fixo apontaria para um mes vazio depois de trocar de ano.
   */
  selectedMonth: number | null;
  setYear: (year: number) => void;
  setSelectedMonth: (month: number | null) => void;
};

const BudgetPeriodContext = createContext<BudgetPeriodCtx | undefined>(undefined);

/**
 * O ano e o mes em foco, partilhados pelas paginas do orcamento. Vivem na
 * moldura e nao em cada pagina: escolher Agosto no grafico do ano e ir ver o
 * mes tem de mostrar Agosto, e um estado por pagina morria na navegacao.
 */
export function BudgetPeriodProvider({ children }: { children: React.ReactNode }) {
  const [year, setYearState] = useState(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);

  // Trocar de ano larga o mes escolhido, pelo motivo escrito no tipo acima.
  const setYear = useCallback((next: number) => {
    setYearState(next);
    setSelectedMonth(null);
  }, []);

  const value = useMemo(
    () => ({ year, selectedMonth, setYear, setSelectedMonth }),
    [year, selectedMonth, setYear]
  );

  return (
    <BudgetPeriodContext.Provider value={value}>
      {children}
    </BudgetPeriodContext.Provider>
  );
}

export function useBudgetPeriod(): BudgetPeriodCtx {
  const ctx = useContext(BudgetPeriodContext);
  if (!ctx) {
    throw new Error("useBudgetPeriod precisa do BudgetPeriodProvider");
  }
  return ctx;
}
