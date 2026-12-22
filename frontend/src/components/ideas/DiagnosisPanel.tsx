import { Panel } from "@/components/t212/Panel";
import { formatPercent } from "@/lib/format";
import type { Diagnosis } from "@/types/ideas";

/**
 * Para onde a carteira pende, calculado pela app. So percentagens, por isso nao
 * ha nada a tapar. Os setores vao em lista ordenada e nao numa barra partida:
 * sao ate treze, e a maioria saia em lascas ilegiveis.
 */
export function DiagnosisPanel({
  title = "Where the portfolio leans",
  diagnosis,
}: {
  title?: string;
  diagnosis: Diagnosis;
}) {
  const { currencies, missingSectors, largest, leaving } = diagnosis;
  const sectors = diagnosis.sectors.filter((s) => s.weight > 0);

  return (
    <Panel title={title}>
      {/* Sem nada que fique, as listas vem vazias: nao e o mesmo que nao faltar
          setor nenhum. */}
      {currencies.length === 0 ? (
        <p className="text-sm text-muted-foreground">There is no portfolio to diagnose.</p>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h3 className="text-sm font-medium">Currency</h3>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {currencies.map(({ currency, weight }) => (
                <li key={currency} className="flex gap-2">
                  <span className="text-muted-foreground">{currency}</span>
                  <span className="font-medium tabular-nums">{formatPercent(weight)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-1.5">
            <h3 className="text-sm font-medium">Sectors</h3>
            <ol className="flex flex-col gap-1.5 text-sm">
              {sectors.map(({ sector, weight }) => (
                <li key={sector} className="flex items-center gap-3">
                  <span className="w-44 shrink-0 truncate text-muted-foreground" title={sector}>
                    {sector}
                  </span>
                  <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-foreground/70"
                      style={{ width: `${Math.min(weight, 1) * 100}%` }}
                    />
                  </span>
                  <span className="w-14 shrink-0 text-right font-medium tabular-nums">
                    {formatPercent(weight)}
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">
              {missingSectors.length === 0
                ? "No sectors missing."
                : `Not held: ${missingSectors.join(", ")}`}
            </p>
          </div>

          {largest && (
            <p className="text-sm">
              Largest position{" "}
              <span className="font-medium tabular-nums">{formatPercent(largest.weight)}</span> (
              {largest.label})
            </p>
          )}
        </div>
      )}

      {leaving.length > 0 && (
        <p className="border-t pt-3 text-sm text-muted-foreground">
          Leaving, not counted above:{" "}
          {leaving
            .map((l) => `${l.label} (${formatPercent(l.shareOfToday)} of today's portfolio)`)
            .join(", ")}
        </p>
      )}
    </Panel>
  );
}
