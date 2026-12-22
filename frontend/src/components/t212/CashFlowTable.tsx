"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowDownToLineIcon,
  ArrowLeftRightIcon,
  ArrowUpFromLineIcon,
  CircleDotIcon,
  PercentIcon,
  ReceiptIcon,
  type LucideIcon,
} from "lucide-react";
import { fetchCashFlows } from "@/services/t212.service";
import { formatDay, formatSignedEur } from "@/lib/format";
import { localIsoDate } from "@/lib/new-year";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { Pager } from "./Pager";
import { Panel } from "./Panel";

// Enche a altura da tabela da carteira ao lado, quando ela esta fechada.
const PAGE = 15;

const TYPES: Record<string, { label: string; icon: LucideIcon }> = {
  DEPOSIT: { label: "Deposit", icon: ArrowDownToLineIcon },
  WITHDRAW: { label: "Withdrawal", icon: ArrowUpFromLineIcon },
  FEE: { label: "Fee", icon: ReceiptIcon },
  TRANSFER: { label: "Transfer", icon: ArrowLeftRightIcon },
  INTEREST_ON_FREE_CASH: { label: "Interest on cash", icon: PercentIcon },
  LENDING_INTEREST: { label: "Lending interest", icon: PercentIcon },
};

/**
 * A marca do orcamento esta aqui e nao so no aviso do fundo: e nesta lista que
 * se procura um deposito especifico quando a grelha do orcamento nao bate. O
 * "atravessa" em si vem de crossesBudget no servidor -- a mesma regra que o
 * bridgeRows usa para escrever a folha, nao uma copia local.
 */
export function CashFlowTable() {
  const hidden = useHiddenValues();
  const today = localIsoDate();
  const [offset, setOffset] = useState(0);

  const { data } = useQuery({
    queryKey: ["t212-cashflows", offset],
    queryFn: () => fetchCashFlows({ limit: PAGE, offset }),
    placeholderData: keepPreviousData,
  });

  return (
    <Panel title="Cash">
      <ul className="flex flex-1 flex-col gap-3.5">
        {(data?.items ?? []).map((c) => {
          const { label, icon: Icon } = TYPES[c.type] ?? { label: c.type, icon: CircleDotIcon };

          return (
            <li key={c.externalId} className="flex items-center gap-3 text-sm">
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDay(c.dateTime, today)}
                  {c.crossesBudget && " · In budget"}
                </p>
              </div>
              <span className="font-medium tabular-nums">
                {formatSignedEur(Number(c.amount), hidden)}
              </span>
            </li>
          );
        })}
      </ul>

      <Pager
        offset={offset}
        size={PAGE}
        total={data?.total}
        empty="No movements"
        onChange={setOffset}
      />
    </Panel>
  );
}
