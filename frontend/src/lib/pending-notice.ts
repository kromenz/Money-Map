export type PendingNoticeView = {
  visible: boolean;
  /** As que esperam que o Excel largue a folha -- sem as rejeitadas. */
  waiting: number;
  showApply: boolean;
  canDiscard: boolean;
};

/**
 * O que o aviso da fila mostra, tirado do componente para se poder testar.
 *
 * O botao de aplicar fica tambem quando so restam rejeitadas: o texto manda
 * acrescentar a linha a folha e diz que entra na proxima aplicacao, e sem o
 * botao nada no ecra a disparava.
 *
 * Descartar fica bloqueado durante um flush. O flush pode ja ter a entrada no
 * lote pronto, e descarta-la a meio deixava na folha um gasto que o
 * utilizador mandou tirar.
 */
/**
 * A razao com que as rotas de flush deixam na fila as entradas de um ano sem
 * livro na pasta (`there is no sheet for <ano> in the budget folder`). Tem de
 * andar a par com o texto dessas rotas.
 */
const NO_WORKBOOK = /^there is no sheet for (\d{4}) in the budget folder$/;

/**
 * Os anos com entradas paradas porque nao tem livro: para cada um, o aviso
 * oferece "Create <ano> workbook". Sem repetidos, por ordem.
 */
export function missingWorkbookYears(failures: { year: number; reason: string }[]): number[] {
  const years = failures.filter((f) => NO_WORKBOOK.test(f.reason)).map((f) => f.year);
  return [...new Set(years)].sort((a, b) => a - b);
}

export function pendingNoticeView(input: {
  count: number;
  rejected: number;
  busy: boolean;
  discarding: boolean;
}): PendingNoticeView {
  const { count, rejected, busy, discarding } = input;
  // count vem do flush (ou do AddEntryBar) e ja inclui as rejeitadas.
  const waiting = Math.max(0, count - rejected);
  const visible = waiting > 0 || rejected > 0;
  return {
    visible,
    waiting,
    showApply: visible,
    canDiscard: !busy && !discarding,
  };
}
