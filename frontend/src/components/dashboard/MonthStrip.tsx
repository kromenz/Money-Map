"use client";

import { MONTH_LABELS, MONTH_NAMES } from "@/lib/format";
import type { StripBar } from "@/lib/month-strip";
import { cn } from "@/lib/utils";

/** "JAN" -> "Jan": na faixa sao etiquetas de botao, nao cabecalhos de coluna. */
const short = (index: number) =>
  MONTH_LABELS[index][0] + MONTH_LABELS[index].slice(1).toLowerCase();

/**
 * Os doze meses do ano em fila, cada um com uma barra do que sobrou. E a forma
 * de trocar de mes sem sair da pagina, e ao mesmo tempo um resumo do ano num
 * relance.
 *
 * Sem montantes de proposito -- nem em texto, nem em title, nem em aria-label.
 * A barra diz o tamanho relativo, que e o que sobrevive com os valores
 * escondidos, e assim a faixa nao tem nada para tapar.
 */
export function MonthStrip({
  bars,
  selectedMonth,
  onSelect,
}: {
  bars: StripBar[];
  selectedMonth: number | null;
  onSelect: (month: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Months"
      className="grid grid-cols-6 gap-1 sm:grid-cols-12">
      {bars.map((bar) => {
        const selected = bar.month === selectedMonth;
        return (
          <button
            key={bar.month}
            type="button"
            aria-pressed={selected}
            aria-label={`${MONTH_NAMES[bar.month]}, show detail`}
            onClick={() => onSelect(bar.month)}
            className={cn(
              "flex min-w-0 flex-col items-center gap-1.5 rounded-lg border border-transparent py-2 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              selected && "border-primary/40 bg-accent"
            )}>
            <span className="flex h-[30px] items-end">
              <span
                className={cn(
                  "w-[18px] rounded-[3px]",
                  // A cor de mau ganha a de seleccionado: um mes em que faltou
                  // dinheiro continua a ser isso depois de se clicar nele.
                  bar.negative
                    ? "bg-destructive"
                    : selected
                      ? "bg-primary"
                      : "bg-muted-foreground/50"
                )}
                style={{ height: bar.height }}
              />
            </span>
            <span
              className={cn(
                "text-xs",
                selected ? "font-semibold text-foreground" : "text-muted-foreground",
                // Um mes sem movimento continua clicavel, como no grafico do
                // ano; so se le mais apagado.
                !bar.active && !selected && "opacity-60"
              )}>
              {short(bar.month)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
