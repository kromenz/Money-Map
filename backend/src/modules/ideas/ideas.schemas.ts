import { z } from "zod";

// Copia propria da lista do frontend (frontend/src/types/ideas.ts): o
// repositorio nao tem pacote partilhado, e os textos tem de ser identicos.
export const GICS = [
  "Communication Services", "Consumer Discretionary", "Consumer Staples",
  "Energy", "Financials", "Health Care", "Industrials", "Information Technology",
  "Materials", "Real Estate", "Utilities",
] as const;
export const SECTORS = [...GICS, "Broad ETF", "Other"] as const;

const MAX_TEXT = 2000;
const text = z.string().max(MAX_TEXT);
const sector = z.enum(SECTORS);

export const tagBodySchema = z.object({
  sector: sector.nullable().optional(),
  leaving: z.boolean().optional(),
});

export const autoTagsBodySchema = z.object({
  sectors: z.array(z.object({ ticker: z.string().min(1), sector })),
});

const diagnosisSchema = z.object({
  currencies: z.array(z.object({ currency: text, weight: z.number() })),
  sectors: z.array(
    z.object({ sector: z.enum([...SECTORS, "Unclassified"]), weight: z.number() })
  ),
  missingSectors: z.array(sector),
  largest: z.object({ label: text, weight: z.number() }).nullable(),
  topThree: z.number().nullable(),
  leaving: z.array(z.object({ ticker: text, label: text, shareOfToday: z.number() })),
});

// O sourceUrl vira um link na pagina: so http e https, nunca javascript:.
const factSchema = z.object({
  text,
  sourceUrl: text.regex(/^https?:\/\//),
  sourceTitle: text,
});

const ideaSchema = z.object({
  kind: z.enum(["add", "new-etf", "new-sector", "new-stock"]),
  title: text,
  instrument: z
    .object({ name: text, ticker: text.nullable(), isin: text.nullable() })
    .nullable(),
  why: text,
  facts: z.array(factSchema).max(8),
  analysts: factSchema.nullable(),
  risks: z.array(text).max(6),
  suggestedAmount: z.number().nonnegative(),
});

/** Em centimos, para 0.1 + 0.2 nao passar de 0.3. */
const cents = (v: number) => Math.round(v * 100);

export const reportBodySchema = z
  .object({
    amount: z.number().positive().max(1_000_000),
    diagnosis: diagnosisSchema,
    ideas: z.array(ideaSchema).min(1).max(5),
  })
  .refine(
    (r) => r.ideas.reduce((sum, i) => sum + cents(i.suggestedAmount), 0) <= cents(r.amount),
    { message: "A soma das ideias passa o valor a investir", path: ["ideas"] }
  );

export type Sector = z.infer<typeof sector>;
export type Diagnosis = z.infer<typeof diagnosisSchema>;
export type Idea = z.infer<typeof ideaSchema>;
export type TagBody = z.infer<typeof tagBodySchema>;
export type AutoTagsBody = z.infer<typeof autoTagsBodySchema>;
export type ReportBody = z.infer<typeof reportBodySchema>;
