import { RequestHandler } from "express";
import { ideasRepo } from "./ideas.repo";
import { autoTagsBodySchema, reportBodySchema, tagBodySchema } from "./ideas.schemas";

export const listTags: RequestHandler = async (req, res, next) => {
  try {
    res.json({ tags: await ideasRepo.listTags((req as any).userId) });
  } catch (err) {
    next(err);
  }
};

export const putTag: RequestHandler<{ ticker: string }> = async (req, res, next) => {
  try {
    const parsed = tagBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Marca invalida" });
      return;
    }
    res.json(await ideasRepo.upsertTag((req as any).userId, req.params.ticker, parsed.data));
  } catch (err) {
    next(err);
  }
};

export const autoTags: RequestHandler = async (req, res, next) => {
  try {
    const parsed = autoTagsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Lista de setores invalida" });
      return;
    }
    res.json({ tags: await ideasRepo.autoFill((req as any).userId, parsed.data.sectors) });
  } catch (err) {
    next(err);
  }
};

export const listReports: RequestHandler = async (req, res, next) => {
  try {
    res.json({ reports: await ideasRepo.listReports((req as any).userId) });
  } catch (err) {
    next(err);
  }
};

export const getReport: RequestHandler<{ id: string }> = async (req, res, next) => {
  try {
    const report = await ideasRepo.getReport((req as any).userId, req.params.id);
    if (!report) {
      res.status(404).json({ error: "Relatorio nao encontrado" });
      return;
    }
    res.json(report);
  } catch (err) {
    next(err);
  }
};

export const createReport: RequestHandler = async (req, res, next) => {
  try {
    const parsed = reportBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Relatorio invalido" });
      return;
    }
    res.json(await ideasRepo.createReport((req as any).userId, parsed.data));
  } catch (err) {
    next(err);
  }
};
