"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  ChartColumn,
  Columns3,
  FilePlus,
  Lightbulb,
  RefreshCw,
  Table2,
  TrendingUp,
} from "lucide-react";
import { DemoToggle } from "@/components/DemoMode";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ValuesToggle } from "@/components/ValuesToggle";
import { useBudgetSync } from "@/context/BudgetSyncContext";
import { localIsoDate, showCreateNextYear } from "@/lib/new-year";
import { cn } from "@/lib/utils";
import { fetchYears } from "@/services/budget.service";
import { CreateYearWorkbookButton } from "./CreateYearWorkbook";
import { SIDEBAR_ROW } from "./sidebar-row";

const NAV = [
  { href: "/dashboard", label: "This month", icon: CalendarDays },
  { href: "/year", label: "Year", icon: ChartColumn },
  { href: "/years", label: "Compare years", icon: Columns3 },
  { href: "/table", label: "Full table", icon: Table2 },
  { href: "/investments", label: "Investments", icon: TrendingUp },
  { href: "/ideas", label: "Ideas", icon: Lightbulb },
] as const;

/**
 * A navegacao e as accoes globais, iguais em todas as paginas.
 *
 * Abaixo de md deixa de ser uma coluna e passa a uma faixa no topo que quebra
 * em linhas. Sem menu de hamburguer: sao nove entradas, cabem, e escondidas
 * atras de um botao deixavam de se ver.
 */
export function Sidebar() {
  const pathname = usePathname();
  const { folderConfigured, scanning, reload } = useBudgetSync();
  const { data: years } = useQuery({ queryKey: ["budget-years"], queryFn: fetchYears });
  // O aviso de sucesso fica depois de o botao sair: o ano novo entra na lista
  // dos anos assim que a pasta o importa.
  const [created, setCreated] = useState<string | null>(null);

  // So com a pasta configurada (e quem escreve o ficheiro) e com a lista dos
  // anos ja carregada: sem ela, qualquer ano parecia em falta.
  const nextYear =
    folderConfigured && years !== undefined
      ? showCreateNextYear(localIsoDate(), years.map((y) => y.year))
      : null;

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
        {nextYear !== null && created === null && (
          <CreateYearWorkbookButton
            year={nextYear}
            className={SIDEBAR_ROW}
            icon={<FilePlus className="size-[18px] shrink-0" />}
            onCreated={setCreated}
          />
        )}
        {created !== null && (
          <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
            {created}
          </p>
        )}
        <DemoToggle />
        <ValuesToggle withLabel />
        <ThemeToggle withLabel />
      </div>
    </aside>
  );
}
