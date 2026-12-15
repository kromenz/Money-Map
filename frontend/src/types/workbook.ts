/** O que o POST /api/workbook/next-year responde. */
export type NextYearResponse =
  | {
      status: "created";
      year: number;
      /** O saldo com que janeiro comeca: a sobra de dezembro do livro de origem. */
      januaryCarry: number;
      /** YYYY-MM-DD: o dia em que esse saldo foi lido. */
      carryDate: string;
    }
  | { status: "error"; reason: string };
