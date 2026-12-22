import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth.middleware";
import {
  autoTags,
  createReport,
  getReport,
  listReports,
  listTags,
  putTag,
} from "./ideas.controller";

const ideasRouter = Router();

ideasRouter.get("/tags", authMiddleware, listTags);
ideasRouter.post("/tags/auto", authMiddleware, autoTags);
ideasRouter.put("/tags/:ticker", authMiddleware, putTag);
ideasRouter.get("/reports", authMiddleware, listReports);
ideasRouter.get("/reports/:id", authMiddleware, getReport);
ideasRouter.post("/reports", authMiddleware, createReport);

export default ideasRouter;
