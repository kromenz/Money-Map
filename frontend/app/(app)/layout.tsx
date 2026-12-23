"use client";

import useRequireAuth from "@/hooks/useRequireAuth";
import { BudgetPeriodProvider } from "@/context/BudgetPeriodContext";
import { BudgetSyncProvider } from "@/context/BudgetSyncContext";
import { Sidebar } from "@/components/shell/Sidebar";
import { BudgetNotices } from "@/components/shell/BudgetNotices";
import { DemoBanner } from "@/components/DemoMode";

/**
 * A moldura das paginas autenticadas: a guarda de sessao, o ano e o mes em
 * foco, a cadeia de arranque e a barra lateral.
 *
 * A guarda vive aqui e nao em cada pagina. Enquanto nao ha utilizador nao se
 * desenha nada -- nem a barra -- para quem chega sem sessao nao ver a app a
 * piscar antes do redireccionamento.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useRequireAuth("/");

  if (loading || !user) return null;

  return (
    <BudgetPeriodProvider>
      <BudgetSyncProvider>
        <div className="flex min-h-dvh flex-col md:flex-row">
          <Sidebar />
          <main className="min-w-0 flex-1 p-6 lg:p-8">
            <DemoBanner />
            <BudgetNotices />
            {children}
          </main>
        </div>
      </BudgetSyncProvider>
    </BudgetPeriodProvider>
  );
}
