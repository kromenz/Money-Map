"use client";

import { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Panel } from "@/components/t212/Panel";
import { ShowAllDialog } from "@/components/t212/ShowAllDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatPercent } from "@/lib/format";
import { tickerSymbol, withWeights, type WeightedHolding } from "@/lib/t212-metrics";
import { cn } from "@/lib/utils";
import { saveTag } from "@/services/ideas.service";
import { SECTORS, type HoldingTag, type Sector } from "@/types/ideas";
import type { Holding } from "@/types/t212";

const COLLAPSED = 8;
const NONE = "none";
const ITEMS = [
  { value: NONE, label: "No sector" },
  ...SECTORS.map((s) => ({ value: s, label: s })),
];

function Row({
  holding,
  tag,
  disabled,
}: {
  holding: WeightedHolding;
  tag: HoldingTag | undefined;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const name = holding.name || tickerSymbol(holding.ticker);
  const save = useMutation({
    mutationFn: (patch: { sector?: Sector | null; leaving?: boolean }) =>
      saveTag(holding.ticker, patch),
    // Devolver a promessa mantem a linha presa ate as marcas novas chegarem.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ideas-tags"] }),
  });
  const leaving = tag?.leaving ?? false;

  return (
    <li className="flex flex-col gap-2 border-b py-2.5 last:border-0">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium" title={name}>
          {name}
        </span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {formatPercent(holding.weight)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Select
          items={ITEMS}
          value={tag?.sector ?? NONE}
          disabled={disabled || save.isPending}
          onValueChange={(value) =>
            save.mutate({ sector: value === NONE ? null : (value as Sector) })
          }>
          <SelectTrigger size="sm" aria-label={`Sector of ${name}`} className="min-w-0 flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {tag?.sectorAuto && tag.sector && (
          <span
            title="Set by a report. Pick a sector to change it."
            className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            auto
          </span>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={leaving}
          aria-label={`Leaving ${name}`}
          disabled={disabled || save.isPending}
          onClick={() => save.mutate({ leaving: !leaving })}
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-sm text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
          <span className={cn(!leaving && "text-muted-foreground")}>Leaving</span>
          <span
            aria-hidden="true"
            className={cn(
              "flex h-4 w-7 rounded-full p-0.5 transition-colors",
              leaving ? "justify-end bg-primary" : "justify-start bg-muted-foreground/40"
            )}>
            <span className="size-3 rounded-full bg-background" />
          </span>
        </button>
      </div>
      {save.isError && (
        <p role="alert" className="text-xs text-destructive">
          Could not save. Try again.
        </p>
      )}
    </li>
  );
}

/**
 * O setor de cada posicao e se esta de saida. As maiores ficam no cartao e a
 * lista toda abre a pedido, como na carteira: sao dezenas de linhas.
 */
export function PositionsTags({
  holdings,
  tags,
  disabled,
}: {
  holdings: Holding[];
  tags: HoldingTag[];
  disabled: boolean;
}) {
  const rows = useMemo(
    () => withWeights(holdings).sort((a, b) => Number(b.currentValue) - Number(a.currentValue)),
    [holdings]
  );
  const tagOf = useMemo(() => new Map(tags.map((t) => [t.ticker, t])), [tags]);

  const list = (shown: WeightedHolding[]) => (
    <ul>
      {shown.map((h) => (
        <Row key={h.ticker} holding={h} tag={tagOf.get(h.ticker)} disabled={disabled} />
      ))}
    </ul>
  );

  return (
    <Panel
      title="Positions"
      actions={
        <span className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "instrument" : "instruments"}
        </span>
      }>
      {/* O diagnostico ao lado conta so a carteira que fica; isto e a de hoje. */}
      <p className="-mt-3 text-xs text-muted-foreground">% of today&apos;s portfolio</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">The portfolio is empty.</p>
      ) : (
        list(rows.slice(0, COLLAPSED))
      )}
      {rows.length > COLLAPSED && (
        <ShowAllDialog
          title="Positions"
          detail={`${rows.length} instruments, % of today's portfolio`}
          count={rows.length}
          className="max-w-xl">
          {list(rows)}
        </ShowAllDialog>
      )}
    </Panel>
  );
}
