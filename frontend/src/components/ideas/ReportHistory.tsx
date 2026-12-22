"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { formatDay, formatEur } from "@/lib/format";
import { localIsoDate } from "@/lib/new-year";
import type { ReportSummary } from "@/services/ideas.service";

/** "22 Dec, 14:05", na hora local: o createdAt vem em UTC. */
export function reportDate(createdAt: string): string {
  const at = new Date(createdAt);
  const time = at.toLocaleTimeString("en-IE", { hour: "2-digit", minute: "2-digit" });
  return `${formatDay(localIsoDate(at), localIsoDate())}, ${time}`;
}

/** Os relatorios anteriores, por data. Abrem a pedido. */
export function ReportHistory({
  reports,
  shownId,
  onOpen,
}: {
  /** Do mais recente para o mais antigo. */
  reports: ReportSummary[];
  shownId: string | null;
  onOpen: (id: string) => void;
}) {
  const hidden = useHiddenValues();
  const [open, setOpen] = useState(false);

  // Nada a abrir: nao ha relatorios, ou o unico ja esta a vista.
  if (reports.length === 0 || (reports.length === 1 && reports[0].id === shownId)) return null;

  const Chevron = open ? ChevronUpIcon : ChevronDownIcon;

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
        Earlier reports
        <Chevron aria-hidden="true" />
      </Button>
      {open && (
        <ul className="flex max-h-64 w-full max-w-sm flex-col gap-0.5 overflow-y-auto">
          {reports.map((r) => (
            <li key={r.id}>
              <Button
                type="button"
                variant={r.id === shownId ? "secondary" : "ghost"}
                aria-current={r.id === shownId ? "true" : undefined}
                className="w-full justify-between tabular-nums"
                onClick={() => onOpen(r.id)}>
                <span>{reportDate(r.createdAt)}</span>
                <span className="text-muted-foreground">
                  {formatEur(Number(r.amount), hidden)}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
