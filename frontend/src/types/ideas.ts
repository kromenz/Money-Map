// O backend tem copia propria das listas de setores
// (backend/src/modules/ideas/ideas.schemas.ts): os textos tem de ser identicos.
export const GICS = ["Communication Services", "Consumer Discretionary", "Consumer Staples",
  "Energy", "Financials", "Health Care", "Industrials", "Information Technology",
  "Materials", "Real Estate", "Utilities"] as const;
export const SECTORS = [...GICS, "Broad ETF", "Other"] as const;
export type Sector = (typeof SECTORS)[number];
export type HoldingTag = { ticker: string; sector: Sector | null; sectorAuto: boolean; leaving: boolean };
export type Diagnosis = {
  currencies: { currency: string; weight: number }[];
  sectors: { sector: Sector | "Unclassified"; weight: number }[];
  missingSectors: Sector[];          // os GICS sem peso nenhum
  largest: { label: string; weight: number } | null;
  topThree: number | null;
  leaving: { ticker: string; label: string; shareOfToday: number }[];
};
export type IdeaKind = "add" | "new-etf" | "new-sector" | "new-stock";
export type IdeaFact = { text: string; sourceUrl: string; sourceTitle: string };
export type Idea = {
  kind: IdeaKind; title: string;
  instrument: { name: string; ticker: string | null; isin: string | null } | null;
  why: string; facts: IdeaFact[]; analysts: IdeaFact | null;
  risks: string[]; suggestedAmount: number;
};
export type IdeaReport = { id: string; createdAt: string; amount: string; diagnosis: Diagnosis; ideas: Idea[] };
