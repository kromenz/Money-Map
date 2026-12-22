// O que o modelo devolve e texto de terceiros, feito a partir de paginas da web.
// Nada e mostrado nem guardado sem passar por aqui. O que daqui sai cumpre os
// limites do backend (backend/src/modules/ideas/ideas.schemas.ts) no numero de
// ideias, factos e riscos, no comprimento dos textos, nos URLs e na soma dos
// valores. O tamanho do corpo do pedido fica limitado por estes tectos na
// pratica, nao por construcao.
import { SECTORS, type Idea, type IdeaFact, type IdeaKind, type Sector } from "@/types/ideas";
import { tickerSymbol } from "./t212-metrics";

const MAX_IDEAS = 5;
const MAX_TEXT = 2000;
const MAX_FACTS = 8;
const MAX_RISKS = 6;
const KINDS: readonly IdeaKind[] = ["add", "new-etf", "new-sector", "new-stock"];

const nullable = (schema: object) => ({ anyOf: [{ type: "null" }, schema] });
const object = (properties: Record<string, object>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const string = { type: "string" };
const stringOrNull = { type: ["string", "null"] };
const factRef = { $ref: "#/$defs/fact" };

export const IDEAS_JSON_SCHEMA: object = {
  ...object({
    ideas: {
      type: "array",
      minItems: 3,
      maxItems: MAX_IDEAS,
      items: object({
        kind: { enum: KINDS },
        title: string,
        instrument: nullable(object({ name: string, ticker: stringOrNull, isin: stringOrNull })),
        why: string,
        facts: { type: "array", minItems: 1, items: factRef },
        analysts: nullable(factRef),
        risks: { type: "array", items: string },
        suggestedAmount: { type: "number" },
      }),
    },
    sectors: { type: "array", items: object({ ticker: string, sector: string }) },
  }),
  $defs: { fact: object({ text: string, sourceUrl: string, sourceTitle: string }) },
};

export class IdeasOutputError extends Error {}

const record = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

// O Postgres recusa o \u0000 e as metades soltas de um par (que o corte aos
// 2000 caracteres tambem pode criar).
const text = (v: unknown): string =>
  typeof v === "string"
    ? v.slice(0, MAX_TEXT).replace(/[\u0000\uD800-\uDFFF]/gu, "").trim()
    : "";

// O URL vira um link na pagina. Um URL cortado apontaria para outro sitio,
// por isso um comprido demais cai.
function webUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const url = new URL(v);
    const web = url.protocol === "http:" || url.protocol === "https:";
    return web && url.href.length <= MAX_TEXT ? url.href : null;
  } catch {
    return null;
  }
}

function fact(v: unknown): IdeaFact | null {
  const raw = record(v);
  if (!raw) return null;
  const sourceUrl = webUrl(raw.sourceUrl);
  const body = text(raw.text);
  return sourceUrl && body ? { text: body, sourceUrl, sourceTitle: text(raw.sourceTitle) } : null;
}

function instrument(v: unknown): Idea["instrument"] {
  const raw = record(v);
  if (!raw) return null;
  const name = text(raw.name);
  const ticker = text(raw.ticker) || null;
  const isin = text(raw.isin) || null;
  return name || ticker || isin ? { name, ticker, isin } : null;
}

/** Em centimos, como o backend soma. O que nao e um valor utilizavel e zero. */
function toCents(v: unknown): number {
  if (typeof v !== "number") return 0;
  const cents = Math.round(v * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : 0;
}

function idea(v: unknown): Idea | null {
  const raw = record(v);
  if (!raw) return null;
  const kind = KINDS.find((k) => k === raw.kind);
  const title = text(raw.title);
  const facts = list(raw.facts).map(fact).filter((f) => f !== null).slice(0, MAX_FACTS);
  if (!kind || !title || facts.length === 0) return null;
  return {
    kind,
    title,
    instrument: instrument(raw.instrument),
    why: text(raw.why),
    facts,
    analysts: fact(raw.analysts),
    risks: list(raw.risks).map(text).filter(Boolean).slice(0, MAX_RISKS),
    suggestedAmount: toCents(raw.suggestedAmount) / 100,
  };
}

// Se a soma passa o valor a investir, cada parte encolhe na mesma proporcao,
// arredondada para baixo ao euro.
function fitAmounts(ideas: Idea[], amount: number): Idea[] {
  const available = Math.round(amount * 100);
  const total = ideas.reduce((sum, i) => sum + toCents(i.suggestedAmount), 0);
  if (total <= available) return ideas;
  return ideas.map((i) => ({
    ...i,
    suggestedAmount: Math.floor((toCents(i.suggestedAmount) * available) / total / 100),
  }));
}

// O modelo escreve "IBE", "IBE.MC" ou "NASDAQ:TTWO"; a app guarda "IBEe_EQ".
// O tickerSymbol vem antes das maiusculas: e a minuscula de "ASMLa_EQ" que lhe
// diz o que tirar.
function symbol(ticker: string): string {
  const local = ticker.slice(ticker.lastIndexOf(":") + 1).trim();
  return tickerSymbol(local).toUpperCase().split(/[._]/)[0];
}

/** A posicao por classificar de que o modelo fala, so se nao houver duvida. */
function findUntagged(ticker: string, untagged: ReadonlySet<string>): string | null {
  const all = [...untagged];
  const exact = all.find((t) => t.toUpperCase() === ticker.toUpperCase());
  if (exact) return exact;
  const matches = all.filter((t) => symbol(t) === symbol(ticker));
  return matches.length === 1 ? matches[0] : null;
}

function sectorTags(v: unknown, untagged: ReadonlySet<string>) {
  const tags = new Map<string, Sector>();
  for (const entry of list(v)) {
    const raw = record(entry);
    const sector = SECTORS.find((s) => s === raw?.sector);
    const ticker = findUntagged(text(raw?.ticker), untagged);
    if (sector && ticker && !tags.has(ticker)) tags.set(ticker, sector);
  }
  return [...tags].map(([ticker, sector]) => ({ ticker, sector }));
}

/** A resposta do pedido que so classifica: um setor por posicao. */
export const SECTORS_JSON_SCHEMA: object = object({
  sectors: { type: "array", items: object({ ticker: string, sector: { enum: SECTORS } }) },
});

/** So setores da lista, e so para posicoes que estavam mesmo por classificar. */
export function parseSectors(
  raw: unknown,
  untagged: ReadonlySet<string>
): { ticker: string; sector: Sector }[] {
  const output = record(raw);
  if (!output) throw new IdeasOutputError("The model did not return an object");
  return sectorTags(output.sectors, untagged);
}

export function parseIdeas(
  raw: unknown,
  ctx: { amount: number; leaving: ReadonlySet<string>; untagged: ReadonlySet<string> }
): { ideas: Idea[]; sectors: { ticker: string; sector: Sector }[] } {
  const output = record(raw);
  if (!output) throw new IdeasOutputError("The model did not return an object");

  const leaving = new Set([...ctx.leaving].map(symbol));
  // O tipo e escolhido pelo modelo, por isso a regra vale para todos. Um
  // reforco sem simbolo nao se pode verificar, e cai.
  const allowed = (i: Idea) => {
    const held = symbol(i.instrument?.ticker ?? "");
    return held ? !leaving.has(held) : i.kind !== "add";
  };

  const ideas = list(output.ideas)
    .map(idea)
    .filter((i) => i !== null)
    .filter(allowed)
    .slice(0, MAX_IDEAS);
  if (ideas.length === 0) throw new IdeasOutputError("The model returned no usable ideas");

  return {
    ideas: fitAmounts(ideas, ctx.amount),
    sectors: sectorTags(output.sectors, ctx.untagged),
  };
}
