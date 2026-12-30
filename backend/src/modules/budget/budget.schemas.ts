import { z } from "zod";

export const importQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});

export const gridQuerySchema = importQuerySchema;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Uma data de calendario que existe, lida sem passar por fuso nenhum. */
function isCalendarDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const back = new Date(Date.UTC(y, mo - 1, d));
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d;
}

export const pendingBodySchema = z
  .object({
    year: z.coerce.number().int().min(2000).max(2100),
    month: z.coerce.number().int().min(1).max(12),
    section: z.enum(["income", "savings", "expenses"]),
    // Vazio e valido: ha categorias fora de qualquer grupo.
    group: z.string(),
    name: z.string().min(1),
    // Dinheiro viaja em string para nao passar por um float pelo caminho.
    // Negativo vale: ha linhas da folha que sao descontos (a Social Security e
    // o IRS vivem em Income com valor negativo). So o zero se recusa.
    amount: z
      .string()
      .refine((v) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) !== 0, {
        message: "amount tem de ser um numero diferente de zero",
      }),
    // Vai parar a uma formula do Excel, que tem um limite de 8192 caracteres --
    // uma etiqueta enorme comia o espaco das compras seguintes na mesma celula.
    note: z.string().trim().max(60).optional(),
    // O dia do gasto, YYYY-MM-DD. Opcional: as entradas de antes desta mudanca
    // nao o tinham, e o flush da-lhes o dia 1 do mes.
    date: z.string().refine(isCalendarDate, { message: "date tem de ser YYYY-MM-DD" }).optional(),
  })
  // A tabela deduz o mes da data. Uma data noutro mes punha o gasto numa
  // coluna da grelha diferente da que o ano/mes da entrada diz.
  .refine(
    (b) =>
      b.date === undefined ||
      b.date.slice(0, 7) === `${b.year}-${String(b.month).padStart(2, "0")}`,
    { message: "date tem de cair no ano e mes da entrada", path: ["date"] }
  );

export const clearBodySchema = z.object({
  ids: z.array(z.string()),
});

/** Ano e mes de uma vista de parcelas. */
export const parcelsQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});
