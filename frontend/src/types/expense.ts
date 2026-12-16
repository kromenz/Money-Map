export type Section = "income" | "savings" | "expenses";

/** A chave de uma celula na folha: que categoria, que mes. */
export type SheetTarget = {
  section: Section;
  group: string;
  name: string;
  /** 1 = Janeiro. */
  month: number;
};

export type NewExpense = SheetTarget & {
  amount: number;
  /**
   * Etiqueta a acompanhar este valor dentro da formula da celula, como
   * `N("PS5")`. Opcional: sem ela a celula fica com o numero a seco, que e
   * como sempre esteve.
   */
  note?: string;
  /**
   * O dia do gasto, YYYY-MM-DD. Vai para a coluna Date da tabela
   * Transactions; num livro sem tabela nao se usa.
   */
  date: string;
};

/**
 * O que o ecra manda ao /api/expense. Sem data: o route calcula-a (hoje, se o
 * mes e o actual; senao o dia 1), porque o ecra nao tem seletor de dia.
 */
export type AddExpenseInput = Omit<NewExpense, "date"> & { year: number };

export type AddExpenseResponse =
  | { status: "written"; year: number }
  | { status: "pending"; year: number; count: number }
  | { status: "error"; reason: string };

export type FlushResponse = {
  applied: number;
  /** Inclui as rejeitadas: continuam na fila ate serem descartadas. */
  stillPending: number;
  failures: { year: number; reason: string }[];
  /**
   * Entradas que a folha do seu ano nao tem onde por -- tipicamente uma
   * categoria renomeada ou apagada depois de o gasto ter entrado na fila.
   * Vem com os dados todos para o ecra as mostrar sem outro pedido.
   */
  rejected: RejectedPending[];
};

export type PendingExpense = {
  id: string;
  year: number;
  month: number;
  section: Section;
  group: string;
  name: string;
  /** Decimal em string, como tudo o que o backend devolve em dinheiro. */
  amount: string;
  /** A etiqueta escrita quando o gasto foi registado, se levou alguma. */
  note: string | null;
  /** YYYY-MM-DD; null nas entradas de antes de a fila guardar o dia. */
  date: string | null;
};

export type RejectedPending = PendingExpense & { reason: string };
