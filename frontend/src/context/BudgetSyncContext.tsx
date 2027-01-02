"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { syncInbox } from "@/services/inbox.service";
import { phoneInboxMessage } from "@/lib/phone-inbox";
import { scanFolder } from "@/services/folder-scan.service";
import { flushPending } from "@/services/expense.service";
import { discardPending } from "@/services/pending.service";
import { flushBridge } from "@/services/bridge.service";
import type { ImportResult } from "@/types/budget";
import type { FolderScanFailure } from "@/types/folder-scan";
import type { FlushResponse, RejectedPending } from "@/types/expense";

type PhoneMessage = ReturnType<typeof phoneInboxMessage>;

type BudgetSyncCtx = {
  /** Arranca a cadeia. So a primeira chamada faz alguma coisa. */
  start: () => void;
  folderConfigured: boolean;
  /** Os anos com livro na pasta; null enquanto o varrimento nao o disse. */
  workbookYears: number[] | null;
  scanning: boolean;
  reload: () => void;
  folderFailures: FolderScanFailure[];
  dismissFolderFailures: () => void;
  pending: number;
  setPending: (count: number) => void;
  pendingFailures: FlushResponse["failures"];
  pendingRejected: RejectedPending[];
  flushing: boolean;
  applyPending: () => Promise<void>;
  discardRejected: (id: string) => Promise<void>;
  phoneMessage: PhoneMessage;
  dismissPhoneMessage: () => void;
  report: ImportResult | null;
  setReport: (report: ImportResult | null) => void;
};

const BudgetSyncContext = createContext<BudgetSyncCtx | undefined>(undefined);

/**
 * A cadeia de arranque -- pasta, telemovel, fila, ponte -- e o estado dos
 * avisos que ela alimenta.
 *
 * Vivia na pagina do dashboard. Passou para a moldura quando o orcamento
 * ganhou varias paginas: o trinco `scanned` tem de sobreviver a navegacao,
 * senao cada troca de pagina voltava a varrer a pasta e a aplicar a fila, e um
 * aviso pendente desaparecia ao sair da pagina que o tinha criado.
 *
 * Quem a dispara continuam a ser as paginas que pedem a grelha (ver
 * useBudgetGrid): so depois de a grelha responder.
 */
export function BudgetSyncProvider({ children }: { children: React.ReactNode }) {
  // O relatorio vive aqui e nao dentro do ImportWorkbook: importar troca de ano,
  // e trocar de ano desmonta a instancia que o estava a mostrar.
  const [report, setReport] = useState<ImportResult | null>(null);

  // A pasta so se sabe configurada depois da primeira resposta do varrimento --
  // o caminho vive do lado servidor e nunca chega aqui.
  const [folderConfigured, setFolderConfigured] = useState(false);
  const [workbookYears, setWorkbookYears] = useState<number[] | null>(null);
  const [folderFailures, setFolderFailures] = useState<FolderScanFailure[]>([]);
  const [scanning, setScanning] = useState(false);
  const [pending, setPending] = useState(0);
  const [pendingFailures, setPendingFailures] = useState<FlushResponse["failures"]>([]);
  const [pendingRejected, setPendingRejected] = useState<RejectedPending[]>([]);
  const [flushing, setFlushing] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState<PhoneMessage>(null);

  const queryClient = useQueryClient();
  const scanned = useRef(false);

  /**
   * Descarrega na folha o que a ponte do Trading 212 ainda lhe deve.
   *
   * Silencioso de proposito, ao contrario do applyPending: os gastos pendentes
   * sao do utilizador e ele espera ve-los aparecer; isto e trabalho de fundo de
   * uma integracao que pode nem estar configurada. O que ficar por escrever
   * continua em divida no servidor e volta a ser tentado -- nada se perde por
   * nao ser dito aqui.
   */
  const applyBridge = useCallback(async () => {
    try {
      const result = await flushBridge();
      if (result.written > 0) {
        await queryClient.invalidateQueries({ queryKey: ["budget-grid"] });
        await queryClient.invalidateQueries({ queryKey: ["budget-parcels"] });
      }
      // A folha ficou escrita mas o servidor nao soube: a proxima corrida
      // escreveria os mesmos valores outra vez. E o unico desfecho aqui que o
      // utilizador tem mesmo de ver.
      for (const failure of result.failures) {
        console.warn(`[bridge] ${failure.year}: ${failure.reason}`);
      }
    } catch (err) {
      console.error("bridge flush failed", err);
    }
  }, [queryClient]);

  /**
   * Vai a caixa do telemovel. Nunca rebenta a cadeia: sem internet, ou com o
   * Worker em baixo, o dashboard tem de abrir e a fila local tem de aplicar
   * na mesma. O backend volta a tentar no seu proprio tick.
   */
  const syncPhone = useCallback(async () => {
    try {
      setPhoneMessage(phoneInboxMessage(await syncInbox()));
    } catch (err) {
      console.warn("phone inbox sync failed", err);
    }
  }, []);

  // Aplicar a fila reescreve o ficheiro e reimporta, por isso a grelha tem de
  // ser reposta a zero -- e o mesmo motivo por que registar um gasto a invalida.
  const applyPending = useCallback(async () => {
    setFlushing(true);
    try {
      const result = await flushPending();
      setPending(result.stillPending);
      setPendingFailures(result.failures);
      setPendingRejected(result.rejected);
      if (result.applied > 0) {
        await queryClient.invalidateQueries({ queryKey: ["budget-grid"] });
        await queryClient.invalidateQueries({ queryKey: ["budget-parcels"] });
      }
    } catch {
      // O aviso fica como esta e o botao volta a ficar clicavel. Uma falha aqui
      // nao perde nada: os pendentes continuam na fila.
    } finally {
      setFlushing(false);
    }
  }, [queryClient]);

  /**
   * Tira uma rejeitada da fila. Se o pedido falhar, a linha fica e o botao
   * volta a ficar clicavel -- nada se perdeu, porque a entrada continua no
   * servidor. Se outro separador ja a tinha tirado, o backend responde
   * cleared 0 sem erro e a linha sai na mesma, que e o que interessa.
   */
  const discardRejected = useCallback(async (id: string) => {
    try {
      await discardPending(id);
    } catch (err) {
      console.error("discard pending failed", err);
      return;
    }
    setPendingRejected((rows) => rows.filter((r) => r.id !== id));
    setPending((n) => Math.max(0, n - 1));
  }, []);

  const runScan = useCallback(
    async (force: boolean) => {
      setScanning(true);
      try {
        const result = await scanFolder(force);

        if (result.status === "not-configured") {
          setFolderConfigured(false);
          setFolderFailures([]);
          return;
        }
        setFolderConfigured(true);

        // Sem sessao nao se guarda nada e deixa-se a porta aberta a nova
        // tentativa; o botao tambem serve para isso.
        if (result.status === "unauthenticated") {
          scanned.current = false;
          return;
        }

        setFolderFailures(result.failed);
        setWorkbookYears(result.workbooks);

        if (!result.fromCache && result.imported.length > 0) {
          await queryClient.invalidateQueries({ queryKey: ["budget-grid"] });
          await queryClient.invalidateQueries({ queryKey: ["budget-parcels"] });
          await queryClient.invalidateQueries({ queryKey: ["budget-years"] });
        }
      } catch (err) {
        // O varrimento e um extra: o dashboard continua a servir com o
        // arrastar-e-largar mesmo que o route handler falhe. Mas a falha nao
        // pode ficar muda -- fica no log e na faixa, para nao parecer que a
        // pasta nunca esteve configurada.
        console.error("folder scan failed", err);
        setFolderConfigured(true);
        setFolderFailures([
          { file: "folder scan", year: null, reason: "the scan itself failed to run" },
        ]);
      } finally {
        setScanning(false);
      }
    },
    [queryClient]
  );

  // So depois de a grelha responder: esse pedido passa pelo interceptor que
  // renova o token, por isso a esta altura o cookie ja esta bom. Varrer antes
  // apanhava um 401 evitavel.
  const start = useCallback(() => {
    if (scanned.current) return;
    scanned.current = true;
    void runScan(false)
      // Entre o varrimento e a fila: o que chega do telemovel entra na fila, e
      // o applyPending a seguir escreve-o na mesma volta.
      .then(() => syncPhone())
      .then(() => applyPending())
      // A ponte por ultimo, e a seguir ao varrimento: e o varrimento que
      // importa a folha e faz o corte avancar, e correr a ponte antes disso
      // era escrever na folha meses que ela ja passou a cobrir.
      .then(() => applyBridge());
  }, [runScan, syncPhone, applyPending, applyBridge]);

  const reload = useCallback(() => void runScan(true), [runScan]);
  const dismissFolderFailures = useCallback(() => setFolderFailures([]), []);
  const dismissPhoneMessage = useCallback(() => setPhoneMessage(null), []);

  const value = useMemo(
    () => ({
      start,
      folderConfigured,
      workbookYears,
      scanning,
      reload,
      folderFailures,
      dismissFolderFailures,
      pending,
      setPending,
      pendingFailures,
      pendingRejected,
      flushing,
      applyPending,
      discardRejected,
      phoneMessage,
      dismissPhoneMessage,
      report,
      setReport,
    }),
    [
      start,
      folderConfigured,
      workbookYears,
      scanning,
      reload,
      folderFailures,
      dismissFolderFailures,
      pending,
      pendingFailures,
      pendingRejected,
      flushing,
      applyPending,
      discardRejected,
      phoneMessage,
      dismissPhoneMessage,
      report,
    ]
  );

  return (
    <BudgetSyncContext.Provider value={value}>{children}</BudgetSyncContext.Provider>
  );
}

export function useBudgetSync(): BudgetSyncCtx {
  const ctx = useContext(BudgetSyncContext);
  if (!ctx) {
    throw new Error("useBudgetSync precisa do BudgetSyncProvider");
  }
  return ctx;
}
