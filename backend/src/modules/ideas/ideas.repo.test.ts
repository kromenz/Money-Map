import { describe, it, expect, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

// Duplo do cliente Prisma, ao estilo do t212.repo.test.ts.
vi.mock("../../db/prisma", () => ({
  prisma: {
    holdingTag: {
      findMany: vi.fn(),
      upsert: vi.fn(),
      createMany: vi.fn(),
      updateMany: vi.fn(),
    },
    ideaReport: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
  },
}));

import { prisma } from "../../db/prisma";
import { ideasRepo } from "./ideas.repo";

const tags = prisma.holdingTag as unknown as Record<
  "findMany" | "upsert" | "createMany" | "updateMany",
  ReturnType<typeof vi.fn>
>;
const reports = prisma.ideaReport as unknown as Record<
  "findMany" | "findFirst" | "create",
  ReturnType<typeof vi.fn>
>;

type Tag = {
  userId: string;
  ticker: string;
  sector: string | null;
  sectorAuto: boolean;
  leaving: boolean;
};

/** Tabela em memoria: o bastante para ver o efeito do autoFill nas linhas. */
let table: Tag[];

const matches = (row: Tag, where: Partial<Tag>) =>
  Object.entries(where).every(([k, v]) => row[k as keyof Tag] === v);

const stored = {
  id: "r1",
  userId: "u1",
  createdAt: new Date("2026-12-22T10:00:00.000Z"),
  amount: new Prisma.Decimal("500"),
  diagnosis: { topThree: 1 },
  ideas: [{ title: "x" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  table = [];

  tags.findMany.mockImplementation(async ({ where }: any) =>
    table.filter((r) => matches(r, where))
  );
  tags.createMany.mockImplementation(async ({ data, skipDuplicates }: any) => {
    for (const d of data) {
      if (table.some((r) => r.userId === d.userId && r.ticker === d.ticker)) {
        if (!skipDuplicates) throw new Error("unique");
        continue;
      }
      table.push({ sector: null, sectorAuto: false, leaving: false, ...d });
    }
  });
  tags.updateMany.mockImplementation(async ({ where, data }: any) => {
    for (const r of table.filter((r) => matches(r, where))) Object.assign(r, data);
  });
  tags.upsert.mockImplementation(async ({ where, create, update }: any) => {
    const key = where.userId_ticker;
    let row = table.find((r) => matches(r, key));
    if (row) Object.assign(row, update);
    else {
      row = { sector: null, sectorAuto: false, leaving: false, ...create } as Tag;
      table.push(row);
    }
    return row;
  });
});

describe("ideasRepo.autoFill", () => {
  it("nao altera uma marca com setor, preenche as vazias e cria as que faltam", async () => {
    table = [
      { userId: "u1", ticker: "AAPL", sector: "Energy", sectorAuto: false, leaving: false },
      { userId: "u1", ticker: "TTWO", sector: null, sectorAuto: false, leaving: true },
      { userId: "u2", ticker: "JNJ", sector: null, sectorAuto: false, leaving: false },
    ];

    const result = await ideasRepo.autoFill("u1", [
      { ticker: "AAPL", sector: "Information Technology" },
      { ticker: "TTWO", sector: "Communication Services" },
      { ticker: "JNJ", sector: "Health Care" },
    ]);

    expect(result).toEqual([
      { ticker: "AAPL", sector: "Energy", sectorAuto: false, leaving: false },
      { ticker: "TTWO", sector: "Communication Services", sectorAuto: true, leaving: true },
      { ticker: "JNJ", sector: "Health Care", sectorAuto: true, leaving: false },
    ]);
    expect(table.find((r) => r.userId === "u2")?.sector).toBeNull();
  });
});

describe("ideasRepo.upsertTag", () => {
  it("um setor posto aqui fica com sectorAuto false", async () => {
    table = [{ userId: "u1", ticker: "AAPL", sector: "Energy", sectorAuto: true, leaving: false }];

    const tag = await ideasRepo.upsertTag("u1", "AAPL", { sector: "Utilities" });

    expect(tag).toEqual({ ticker: "AAPL", sector: "Utilities", sectorAuto: false, leaving: false });
  });

  it("mudar so leaving nao mexe no setor nem no sectorAuto", async () => {
    table = [{ userId: "u1", ticker: "AAPL", sector: "Energy", sectorAuto: true, leaving: false }];

    const tag = await ideasRepo.upsertTag("u1", "AAPL", { leaving: true });

    expect(tag).toEqual({ ticker: "AAPL", sector: "Energy", sectorAuto: true, leaving: true });
  });
});

describe("ideasRepo relatorios", () => {
  it("getReport de outro utilizador devolve null", async () => {
    reports.findFirst.mockImplementation(async ({ where }: any) =>
      where.id === stored.id && where.userId === stored.userId ? stored : null
    );

    expect(await ideasRepo.getReport("u2", "r1")).toBeNull();
    expect(await ideasRepo.getReport("u1", "r1")).toEqual({
      id: "r1",
      createdAt: "2026-12-22T10:00:00.000Z",
      amount: "500.00",
      diagnosis: stored.diagnosis,
      ideas: stored.ideas,
    });
  });

  it("listReports pede do mais recente para o mais antigo e formata as linhas", async () => {
    reports.findMany.mockResolvedValue([stored]);

    expect(await ideasRepo.listReports("u1")).toEqual([
      { id: "r1", createdAt: "2026-12-22T10:00:00.000Z", amount: "500.00" },
    ]);
    expect(reports.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "u1" }, orderBy: { createdAt: "desc" } })
    );
  });

  it("createReport grava o amount como Decimal com duas casas", async () => {
    reports.create.mockResolvedValue(stored);

    const saved = await ideasRepo.createReport("u1", {
      amount: 500,
      diagnosis: stored.diagnosis as any,
      ideas: stored.ideas as any,
    });

    const { data } = reports.create.mock.calls[0][0];
    expect(data.userId).toBe("u1");
    expect(data.amount).toBeInstanceOf(Prisma.Decimal);
    expect(data.amount.toFixed(2)).toBe("500.00");
    expect(saved.amount).toBe("500.00");
  });
});
