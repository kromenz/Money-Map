"use client";

import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBudgetSync } from "@/context/BudgetSyncContext";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { nextYearCreatedMessage } from "@/lib/new-year";
import { createNextYearWorkbook } from "@/services/workbook.service";

/**
 * O botao "New <ano> workbook", comum a barra lateral e ao aviso da fila.
 *
 * Ao criar, devolve ao pai o aviso de sucesso: e o pai que o guarda, porque o
 * botao deixa de fazer sentido (e desaparece) assim que o ano novo aparece na
 * lista dos anos, e o aviso tem de ficar. A seguir varre a pasta, que importa
 * o ficheiro novo, e invalida a lista dos anos.
 */
export function CreateYearWorkbookButton({
  year,
  className,
  icon,
  onCreated,
}: {
  year: number;
  className?: string;
  /** O icone a frente do texto, como as outras linhas da barra lateral. */
  icon?: React.ReactNode;
  onCreated: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const { reload } = useBudgetSync();
  const hidden = useHiddenValues();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const result = await createNextYearWorkbook(year);
      // Comparacao com o literal nos dois ramos: sem strictNullChecks e o que
      // estreita a uniao.
      if (result.status === "error") {
        setError(result.reason);
        return;
      }
      if (result.status === "created") {
        onCreated(nextYearCreatedMessage(result.januaryCarry, result.carryDate, hidden));
        reload();
        await queryClient.invalidateQueries({ queryKey: ["budget-years"] });
      }
    } catch {
      setError("could not reach the app server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => void create()} disabled={busy} className={className}>
        {icon}
        {/* "New" e nao "Create": com o verbo comprido o texto nao cabia numa
            linha da barra lateral e partia em duas. */}
        {busy ? "Creating…" : `New ${year} workbook`}
      </button>
      {error !== null && <p className="px-3 text-xs text-destructive">{error}</p>}
    </>
  );
}
