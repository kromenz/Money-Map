import { formatPercent } from "@/lib/format";
import { allocation } from "@/lib/t212-metrics";
import type { Holding } from "@/types/t212";

const TOP = 5;
const colorOf = (i: number) => (i < TOP ? `var(--chart-${i + 1})` : "var(--muted-foreground)");

/** Onde esta o dinheiro: as cinco maiores posicoes e o resto junto. */
export function AllocationBar({ holdings }: { holdings: Holding[] }) {
  const slices = allocation(holdings, TOP);
  if (slices.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {slices.map((s, i) => (
          <span
            key={s.label}
            className="min-w-1"
            style={{ flexGrow: s.weight, flexBasis: 0, background: colorOf(i) }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: colorOf(i) }}
            />
            {s.label}
            <span className="tabular-nums text-muted-foreground">{formatPercent(s.weight)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
