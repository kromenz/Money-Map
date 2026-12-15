export type GridRow = {
  categoryId: string;
  section: "income" | "savings" | "expenses";
  group: string;
  name: string;
  months: string[];
  total: string;
};

export type SectionTotal = {
  section: string;
  months: string[];
  total: string;
};

export type GridResponse = {
  year: number;
  rows: GridRow[];
  sectionTotals: SectionTotal[];
};

export type MonthComparison = {
  scope: string;
  month: number;
  sheet: string;
  imported: string;
  ok: boolean;
};

/**
 * O que a reconciliacao da ponte do Trading 212 fez a seguir a importacao.
 * Importar a folha faz o corte avancar, e por isso e no import que as linhas
 * que a ponte tinha criado saem da grelha.
 */
export type BridgeReconcile = {
  created: number;
  deleted: number;
  /** So quando a reconciliacao falhou; a importacao passou na mesma. */
  error?: string;
};

export type ImportResult = {
  year: number;
  categoriesCreated: number;
  transactionsWritten: number;
  comparisons: MonthComparison[];
  structure: {
    sections: number;
    groups: string[];
    categories: number;
    comparisonsMade: number;
    comparisonsSkipped: number;
  };
  allMatch: boolean;
  bridge: BridgeReconcile;
  /** Linhas da tabela Transactions que nenhuma celula da grelha conta. */
  notCounted: NotCountedRow[];
  /** Celulas SUMIFS cujas linhas nao somam ao valor em cache. */
  parcelMismatches: ParcelMismatch[];
};

/** O mesmo tipo do backend (budget.parser.ts). */
export type NotCountedRow = {
  row: number;
  /** O texto do Month tal como esta na tabela ("" se vazio). */
  month: string;
  category: string;
  amount: number;
};

export type ParcelMismatch = {
  /** Endereco na grelha, ex.: "C61". */
  cell: string;
  name: string;
  month: number;
};

export type YearWithData = {
  year: number;
  transactions: number;
};

export type CellChange = {
  scope: string;
  name: string;
  month: number;
  from: string | null;
  to: string | null;
  kind: "changed" | "added" | "removed";
};

export type DiffSummary = {
  changed: number;
  added: number;
  removed: number;
  equal: number;
};

/** O mesmo nome que o backend da a isto, para nao haver dois vocabularios. */
export type PreviewResult = {
  year: number;
  summary: DiffSummary;
  changes: CellChange[];
};
