"use client";

import { usePathname } from "next/navigation";
import { ImportReport } from "@/components/ImportReport";
import { FolderScanNotice } from "@/components/dashboard/FolderScanNotice";
import { PendingNotice } from "@/components/dashboard/PendingNotice";
import { PhoneInboxNotice } from "@/components/dashboard/PhoneInboxNotice";
import { useBudgetSync } from "@/context/BudgetSyncContext";

/**
 * Os avisos da cadeia de arranque, no topo de todas as paginas da moldura.
 *
 * Em todas e nao so nas do orcamento: um gasto a espera de que o Excel feche
 * continua a espera quando se vai ver os investimentos, e um aviso que so
 * existe numa pagina e um aviso que se perde.
 *
 * O contentor nao se desenha vazio -- cada aviso devolve null quando nao tem
 * nada a dizer, e o `empty:hidden` tira o espaco que sobraria.
 */
/** As paginas com selector de ano -- as que conseguem limpar o relatorio. */
const BUDGET_PAGES = ["/dashboard", "/year", "/table"];

export function BudgetNotices() {
  const sync = useBudgetSync();
  const pathname = usePathname();

  return (
    <div className="mb-6 space-y-4 empty:hidden">
      <FolderScanNotice
        failed={sync.folderFailures}
        onDismiss={sync.dismissFolderFailures}
      />
      {/* O relatorio e o unico que nao aparece em todo o lado: so sai do ecra
          ao trocar de ano ou ao importar outra vez, e as paginas sem selector
          de ano nao tinham forma de o tirar. */}
      {sync.report && BUDGET_PAGES.includes(pathname) && (
        <ImportReport result={sync.report} />
      )}
      <PhoneInboxNotice
        message={sync.phoneMessage}
        onDismiss={sync.dismissPhoneMessage}
      />
      <PendingNotice
        count={sync.pending}
        busy={sync.flushing}
        onApply={sync.applyPending}
        failures={sync.pendingFailures}
        rejected={sync.pendingRejected}
        onDiscard={sync.discardRejected}
      />
    </div>
  );
}
