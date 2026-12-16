import { Prisma } from "@prisma/client";
import { prisma } from "../../db/prisma";

export type PendingRow = {
  id: string;
  year: number;
  month: number;
  section: string;
  group: string;
  name: string;
  amount: Prisma.Decimal;
  note: string | null;
  /** O dia do gasto (@db.Date, meia-noite UTC). null nas entradas antigas. */
  date: Date | null;
};

export type PendingResponse = Omit<PendingRow, "amount" | "date"> & {
  amount: string;
  /** YYYY-MM-DD, ou null se a entrada e de antes de a fila guardar o dia. */
  date: string | null;
};

const SELECT = {
  id: true,
  year: true,
  month: true,
  section: true,
  group: true,
  name: true,
  amount: true,
  note: true,
  date: true,
} as const;

/**
 * YYYY-MM-DD -> o Date que o Prisma pede para um @db.Date. O Prisma recusa a
 * data sem hora; meia-noite UTC guarda exactamente esse dia, seja qual for o
 * fuso do servidor.
 */
export function pendingDateValue(date: string | undefined): Date | undefined {
  return date === undefined ? undefined : new Date(`${date}T00:00:00.000Z`);
}

/**
 * Decimal nao sobrevive ao JSON. Dinheiro sai em string, como no resto da API.
 * A data sai so com o dia: lida em UTC, que e como o @db.Date a devolve.
 */
export function toPendingResponse(rows: PendingRow[]): PendingResponse[] {
  return rows.map((r) => ({
    ...r,
    amount: r.amount.toFixed(2),
    date: r.date ? r.date.toISOString().slice(0, 10) : null,
  }));
}

export async function addPending(
  userId: string,
  input: {
    year: number;
    month: number;
    section: string;
    group: string;
    name: string;
    amount: string;
    note?: string;
    date?: string;
  }
): Promise<{ id: string }> {
  const row = await prisma.pendingExpense.create({
    data: {
      userId,
      ...input,
      amount: new Prisma.Decimal(input.amount),
      date: pendingDateValue(input.date),
    },
    select: { id: true },
  });
  return row;
}

/** Por ordem de chegada: aplicar fora de ordem daria outra formula na celula. */
export async function listPending(userId: string): Promise<PendingResponse[]> {
  const rows = await prisma.pendingExpense.findMany({
    where: { userId },
    select: SELECT,
    orderBy: { createdAt: "asc" },
  });
  return toPendingResponse(rows);
}

/** O userId no where nao e redundante: impede apagar a fila de outra pessoa. */
export async function clearPending(
  userId: string,
  ids: string[]
): Promise<number> {
  if (ids.length === 0) return 0;
  const { count } = await prisma.pendingExpense.deleteMany({
    where: { userId, id: { in: ids } },
  });
  return count;
}
