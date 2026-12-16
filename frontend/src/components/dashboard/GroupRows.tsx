"use client";

import { formatEur, formatPercent } from "@/lib/format";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { SLOTS } from "@/lib/group-slots";

/**
 * A despesa do mes por grupo, uma linha por grupo.
 *
 * Na pagina do mes substitui a barra empilhada do GroupComposition: com seis
 * grupos a legenda em fila obrigava a ir e voltar entre o quadradinho e o
 * segmento, e aqui o nome, o valor e a barra estao na mesma linha. A barra
 * empilhada continua na pagina do ano, onde a pergunta e a proporcao.
 *
 * As cores sao as mesmas posicoes da rampa (SLOTS[i]), para o "What was
 * bought" mais abaixo herdar a cor certa de cada grupo.
 */
export function GroupRows({
  byGroup,
  emptyMessage,
}: {
  byGroup: { group: string; amount: number }[];
  // O componente nao sabe se esta a mostrar um mes ou um ano, e nao devia
  // adivinhar: quem o usa e que sabe o que dizer quando nao ha nada.
  emptyMessage: string;
}) {
  const hidden = useHiddenValues();

  // Reembolsos podem deixar um grupo com total liquido negativo (ver
  // budget-metrics.ts). Isso e correcto para os totais, mas uma barra de
  // comprimento negativo nao existe. O indice original fica guardado antes de
  // filtrar: e ele que escolhe a cor, e tem de bater com o slotOfGroup.
  const positive = byGroup
    .map((g, slot) => ({ ...g, slot }))
    .filter((g) => g.amount > 0);
  const total = positive.reduce((s, g) => s + g.amount, 0);

  if (total === 0) {
    return (
      <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  // Escala comum: a barra mais comprida e o maior grupo, e as outras leem-se
  // contra ela.
  const widest = Math.max(...positive.map((g) => g.amount));

  return (
    <ul className="flex flex-col gap-4">
      {positive.map((g) => (
        // Indice na chave, nao o nome: um grupo importado chamado "Other"
        // colidia com o rotulo sintetico do tecto de cinco grupos.
        <li key={g.slot} className="flex flex-col gap-2">
          <div className="flex items-baseline gap-3 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{g.group}</span>
            {!hidden && (
              <span className="text-muted-foreground tabular-nums">
                {formatPercent(g.amount / total)}
              </span>
            )}
            {/* Com os valores tapados fica a quota -- que e exactamente o que
                o comprimento da barra ja desenha. Nao e informacao nova a
                escapar: e o mesmo numero, escrito. */}
            <span className="w-24 text-right font-semibold tabular-nums">
              {hidden ? formatPercent(g.amount / total) : formatEur(g.amount)}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-2 rounded-[4px]"
            style={{
              width: `${Math.max(2, (g.amount / widest) * 100)}%`,
              background: SLOTS[g.slot],
            }}
          />
        </li>
      ))}
    </ul>
  );
}
