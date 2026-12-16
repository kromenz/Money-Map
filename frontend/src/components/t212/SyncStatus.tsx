"use client";

import { RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/format";
import { localIsoDate } from "@/lib/new-year";
import { t212StageLabel } from "@/lib/t212-labels";
import { cn } from "@/lib/utils";
import type { SyncStatus as Status } from "@/types/t212";

function when(iso: string | null): string {
  if (!iso) return "never";
  const date = new Date(iso);
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const today = localIsoDate();
  const day = localIsoDate(date);
  return day === today ? time : `${formatDay(day, today)}, ${time}`;
}

/**
 * Uma hora so, a da etapa mais atrasada: "Synced 11:21" tem de ser verdade para
 * tudo o que esta na pagina. A hora de cada etapa fica no title.
 */
export function SyncControl({
  status,
  onSync,
  syncing,
}: {
  status: Status[];
  onSync: () => void;
  syncing: boolean;
}) {
  const runs = status.map((s) => s.lastRunAt).filter((r): r is string => r !== null);
  const complete = runs.length > 0 && runs.length === status.length;
  const failed = status.some((s) => s.lastError);

  return (
    <>
      <span
        className="mr-1 flex items-center gap-2 text-sm text-muted-foreground"
        title={status.map((s) => `${t212StageLabel(s.kind)}: ${when(s.lastRunAt)}`).join("\n")}>
        <span
          aria-hidden="true"
          className={cn(
            "size-2 rounded-full",
            failed ? "bg-destructive" : complete ? "bg-gain" : "bg-muted-foreground"
          )}
        />
        <span className="tabular-nums">
          {complete ? `Synced ${when(runs.sort()[0])}` : "Not fully synced"}
        </span>
      </span>
      <Button
        type="button"
        variant="outline"
        className="h-10 px-3"
        onClick={onSync}
        disabled={syncing}>
        <RefreshCwIcon className={cn(syncing && "animate-spin")} />
        {syncing ? "Syncing…" : "Sync now"}
      </Button>
    </>
  );
}

/**
 * Por etapa e nao um estado global: posicoes actualizadas com dividendos em
 * falta e um resultado legitimo, e um "erro" unico dava a entender que nada foi
 * sincronizado. So aparece quando ha o que dizer.
 *
 * Os itens saltados nao sao alarmantes, mas tem de se ver: foi assim que sete
 * posicoes desapareceram em silencio, com tudo a dizer que correu bem.
 */
export function SyncIssues({ status }: { status: Status[] }) {
  const issues = status.filter((s) => s.lastError || s.lastSkipped > 0);
  if (issues.length === 0) return null;

  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      {issues.map((s) => (
        <li key={s.kind} className="flex flex-wrap gap-x-1.5">
          <span className="font-medium">{t212StageLabel(s.kind)}</span>
          {s.lastError && (
            <span className="text-destructive" title={s.lastError}>
              failed, last run {when(s.lastRunAt)}
            </span>
          )}
          {s.lastSkipped > 0 && (
            <span className="text-amber-700 dark:text-amber-500">
              {s.lastSkipped} {s.lastSkipped === 1 ? "item" : "items"} skipped on the last run
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
