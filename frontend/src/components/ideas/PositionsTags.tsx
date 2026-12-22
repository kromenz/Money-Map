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
// A coluna do setor, a meio: a mesma largura no cabecalho e em cada linha, para
// as etiquetas comecarem todas no mesmo sitio. Cabe "Communication Services".
const SECTOR_COLUMN = "flex w-48 shrink-0 justify-start";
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
    // Uma linha por posicao: o nome e, a meio, o setor como etiqueta que se
    // clica para mudar. Era uma caixa de escolha a toda a largura por posicao,
    // e setenta e tal caixas empilhadas liam-se como um formulario por preencher.
    <li className="border-b py-2 last:border-0">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={name}>
          {name}
        </span>
        <div className={SECTOR_COLUMN}>
          <Select
            items={ITEMS}
            value={tag?.sector ?? NONE}
            disabled={disabled || save.isPending}
            onValueChange={(value) =>
              save.mutate({ sector: value === NONE ? null : (value as Sector) })
            }>
            <SelectTrigger
              size="sm"
              aria-label={`Sector of ${name}`}
              title={
                tag?.sectorAuto && tag.sector
                  ? "Filled in automatically. Click to change it."
                  : "Click to change the sector"
              }
              className={cn(
                "w-auto max-w-full gap-1 rounded-full px-2.5 text-xs data-[size=sm]:h-6",
                tag?.sector
                  ? "border-transparent bg-muted"
                  : "border-dashed text-muted-foreground"
              )}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="start" className="w-auto">
              {ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="w-14 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
          {formatPercent(holding.weight)}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={leaving}
          aria-label={`Leaving ${name}`}
          title={leaving ? "Marked as leaving" : "Mark as leaving"}
          disabled={disabled || save.isPending}
          onClick={() => save.mutate({ leaving: !leaving })}
          className="flex w-14 shrink-0 justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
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
      {/* O diagnostico ao lado conta so a carteira que fica; o peso aqui e o da
          de hoje. */}
      <li
        aria-hidden="true"
        className="flex items-center gap-3 border-b pb-1.5 text-xs text-muted-foreground">
        <span className="flex-1">Position</span>
        <span className={SECTOR_COLUMN}>Sector</span>
        <span className="w-14 text-right" title="% of today's portfolio">
          Today
        </span>
        <span className="w-14 text-center">Leaving</span>
      </li>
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
