import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import morgan from "morgan";
import authRoutes from "./modules/auth/auth.routes";
import usersRouter from "./modules/user/user.routes";
import tokenRouter from "./modules/token/token.routes";
import budgetRouter from "./modules/budget/budget.routes";
import t212Router from "./modules/t212/t212.routes";
import inboxRouter from "./modules/inbox/inbox.routes";
import ideasRouter from "./modules/ideas/ideas.routes";
import { routeNotFound } from "./middlewares/routeNotFound";

export const app = express();

app.use(morgan("dev"));

app.use(express.json());
app.use(cookieParser());
app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || "http://localhost:3000",
    credentials: true,
  })
);

app.get("/", (req, res) => {
  res.send("Express 5 + TypeScript API Server");
});

app.use("/auth", authRoutes);
app.use("/user", usersRouter);
app.use("/token", tokenRouter);
app.use("/budget", budgetRouter);
app.use("/t212", t212Router);
app.use("/inbox", inboxRouter);
app.use("/ideas", ideasRouter);

//Error handler(s)
app.use(routeNotFound);

app.use((err: any, req: any, res: any, next: any) => {
  console.error(err);
  res.status(500).json({ error: err.message || "Internal" });
});

export default app;
