import { Prisma } from "@prisma/client";
import { prisma } from "../../db/prisma";
import type {
  AutoTagsBody,
  Diagnosis,
  Idea,
  ReportBody,
  Sector,
  TagBody,
} from "./ideas.schemas";

export type HoldingTag = {
  ticker: string;
  sector: Sector | null;
  sectorAuto: boolean;
  leaving: boolean;
};

export type IdeaReport = {
  id: string;
  createdAt: string;
  amount: string;
  diagnosis: Diagnosis;
  ideas: Idea[];
};

const TAG_FIELDS = { ticker: true, sector: true, sectorAuto: true, leaving: true } as const;

const toTag = (row: {
  ticker: string;
  sector: string | null;
  sectorAuto: boolean;
  leaving: boolean;
}): HoldingTag => ({
  ticker: row.ticker,
  sector: row.sector as Sector | null,
  sectorAuto: row.sectorAuto,
  leaving: row.leaving,
});

const toSummary = (row: { id: string; createdAt: Date; amount: Prisma.Decimal }) => ({
  id: row.id,
  createdAt: row.createdAt.toISOString(),
  amount: row.amount.toFixed(2),
});

// O Json so entra na base pelo createReport, ja validado pelo zod.
const toReport = (row: {
  id: string;
  createdAt: Date;
  amount: Prisma.Decimal;
  diagnosis: Prisma.JsonValue;
  ideas: Prisma.JsonValue;
}): IdeaReport => ({
  ...toSummary(row),
  diagnosis: row.diagnosis as unknown as Diagnosis,
  ideas: row.ideas as unknown as Idea[],
});

async function listTags(userId: string): Promise<HoldingTag[]> {
  const rows = await prisma.holdingTag.findMany({
    where: { userId },
    select: TAG_FIELDS,
    orderBy: { ticker: "asc" },
  });
  return rows.map(toTag);
}

export const ideasRepo = {
  listTags,

  async upsertTag(userId: string, ticker: string, patch: TagBody): Promise<HoldingTag> {
    // Um setor escolhido aqui (mesmo null) deixa de ser automatico.
    const data = {
      ...patch,
      ...(patch.sector !== undefined && { sectorAuto: false }),
    };
    const row = await prisma.holdingTag.upsert({
      where: { userId_ticker: { userId, ticker } },
      create: { userId, ticker, ...data },
      update: data,
      select: TAG_FIELDS,
    });
    return toTag(row);
  },

  /** So preenche setores vazios; uma escolha do utilizador nunca e pisada. */
  async autoFill(userId: string, sectors: AutoTagsBody["sectors"]): Promise<HoldingTag[]> {
    await prisma.holdingTag.createMany({
      data: sectors.map(({ ticker, sector }) => ({ userId, ticker, sector, sectorAuto: true })),
      skipDuplicates: true,
    });
    // O filtro sector: null vai no proprio update, para nao haver janela entre
    // ler e escrever.
    for (const { ticker, sector } of sectors) {
      await prisma.holdingTag.updateMany({
        where: { userId, ticker, sector: null },
        data: { sector, sectorAuto: true },
      });
    }
    return listTags(userId);
  },

  async listReports(userId: string) {
    const rows = await prisma.ideaReport.findMany({
      where: { userId },
      select: { id: true, createdAt: true, amount: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toSummary);
  },

  async getReport(userId: string, id: string): Promise<IdeaReport | null> {
    const row = await prisma.ideaReport.findFirst({ where: { id, userId } });
    return row ? toReport(row) : null;
  },

  async createReport(userId: string, body: ReportBody): Promise<IdeaReport> {
    const row = await prisma.ideaReport.create({
      data: {
        userId,
        amount: new Prisma.Decimal(body.amount.toFixed(2)),
        diagnosis: body.diagnosis,
        ideas: body.ideas,
      },
    });
    return toReport(row);
  },
};
