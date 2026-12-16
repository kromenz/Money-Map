"use client";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * A mesma forma do caminho feliz em renderContent() (app/(app)/dashboard/page.tsx):
 * a faixa dos meses, as duas colunas (cartao da sobra e composicao a esquerda,
 * painel de registo a direita) e o bloco largo das compras. Sem isto o
 * esqueleto nao se parece com o que carrega a seguir e o ecra reflui quando os
 * dados chegam.
 */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-[74px] w-full" />

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[2_1_480px] flex-col gap-6">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
          <Skeleton className="h-[30rem] w-full" />
        </div>
      </div>

      <Skeleton className="h-56 w-full" />
    </div>
  );
}
