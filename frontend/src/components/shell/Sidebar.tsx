"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  ChartColumn,
  Columns3,
  RefreshCw,
  Table2,
  TrendingUp,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ValuesToggle } from "@/components/ValuesToggle";
import { useBudgetSync } from "@/context/BudgetSyncContext";
import { cn } from "@/lib/utils";
import { SIDEBAR_ROW } from "./sidebar-row";

const NAV = [
  { href: "/dashboard", label: "This month", icon: CalendarDays },
  { href: "/year", label: "Year", icon: ChartColumn },
  { href: "/years", label: "Compare years", icon: Columns3 },
  { href: "/table", label: "Full table", icon: Table2 },
  { href: "/investments", label: "Investments", icon: TrendingUp },
] as const;

/**
 * A navegacao e as accoes globais, iguais em todas as paginas.
 *
 * Abaixo de md deixa de ser uma coluna e passa a uma faixa no topo que quebra
 * em linhas. Sem menu de hamburguer: sao oito entradas, cabem, e escondidas
 * atras de um botao deixavam de se ver.
 */
export function Sidebar() {
  const pathname = usePathname();
  const { folderConfigured, scanning, reload } = useBudgetSync();

  return (
    <aside className="flex shrink-0 flex-col gap-4 border-b bg-sidebar p-3 md:sticky md:top-0 md:h-dvh md:w-56 md:gap-6 md:border-b-0 md:border-r md:py-5">
      <div className="flex items-center gap-2.5 px-2">
        {/* Tres barras: o mesmo desenho do grafico mensal, em miniatura. */}
        <span
          aria-hidden="true"
          className="flex size-7 items-end justify-center gap-[3px] rounded-lg bg-primary pb-[7px]">
          <span className="h-[7px] w-1 rounded-[1px] bg-primary-foreground" />
          <span className="h-[13px] w-1 rounded-[1px] bg-primary-foreground" />
          <span className="h-[10px] w-1 rounded-[1px] bg-primary-foreground" />
        </span>
        <span className="font-semibold tracking-tight">Money Map</span>
      </div>

      <nav aria-label="Sections" className="flex flex-wrap gap-0.5 md:flex-col">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                SIDEBAR_ROW,
                active && "bg-sidebar-accent text-foreground"
              )}>
              <Icon className="size-[18px] shrink-0" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-wrap gap-0.5 border-t pt-3 md:mt-auto md:flex-col">
        {/* So com a pasta configurada, como sempre foi: sem ela o botao nao
            tinha nada para recarregar. */}
        {folderConfigured && (
          <button
            type="button"
            onClick={reload}
            disabled={scanning}
            className={SIDEBAR_ROW}>
            <RefreshCw className={cn("size-[18px] shrink-0", scanning && "animate-spin")} />
            {scanning ? "Reloading…" : "Reload from folder"}
          </button>
        )}
        <ValuesToggle withLabel />
        <ThemeToggle withLabel />
      </div>
    </aside>
  );
}
