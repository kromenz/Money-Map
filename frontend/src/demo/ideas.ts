import { diagnose } from "@/lib/portfolio-diagnosis";
import type { Diagnosis, HoldingTag, Idea, IdeaReport, Sector } from "@/types/ideas";
import type { Holding } from "@/types/t212";
import { cents, daysBefore } from "./rand";
import { DEMO_SECTORS } from "./portfolio";

type Template = Omit<Idea, "suggestedAmount"> & { share: number };

// Um relatorio de exemplo, escrito a mao. Os factos sao descricoes gerais dos
// proprios fundos e empresas, com a pagina do emitente como fonte; nao ha
// opinioes de analistas nem numeros de mercado, para nada aqui passar por
// pesquisa feita hoje.
const TEMPLATES: Template[] = [
  {
    share: 0.4,
    kind: "add",
    title: "Keep building the global core",
    instrument: { name: "Vanguard FTSE All-World (Acc)", ticker: "VWCE", isin: "IE00BK5BQT80" },
    why: "Most of this portfolio sits in a handful of single companies. Adding to the global fund you already hold spreads new money across thousands of companies instead of raising any one bet.",
    facts: [
      {
        text: "The fund follows the FTSE All-World index, which covers large and mid-sized companies in developed and emerging markets.",
        sourceUrl: "https://www.vanguard.com",
        sourceTitle: "vanguard.com",
      },
      {
        text: "It is an accumulating share class: dividends are reinvested inside the fund instead of being paid out.",
        sourceUrl: "https://www.vanguard.com",
        sourceTitle: "vanguard.com",
      },
    ],
    analysts: null,
    risks: [
      "A global equity fund still falls when stock markets fall.",
      "More than half of the index is US companies, so it does not remove the dollar exposure.",
    ],
  },
  {
    share: 0.25,
    kind: "new-etf",
    title: "A first step outside shares",
    instrument: {
      name: "iShares Core Global Aggregate Bond (EUR Hedged)",
      ticker: "AGGH",
      isin: "IE00BDBRDM35",
    },
    why: "Everything held today is shares. A broad bond fund hedged to the euro would move differently from the rest and lower how much of the portfolio depends on the dollar.",
    facts: [
      {
        text: "The fund follows the Bloomberg Global Aggregate Bond index, made of investment-grade government and corporate bonds.",
        sourceUrl: "https://www.ishares.com",
        sourceTitle: "ishares.com",
      },
      {
        text: "The share class is hedged to the euro, which is meant to take currency swings out of the return.",
        sourceUrl: "https://www.ishares.com",
        sourceTitle: "ishares.com",
      },
    ],
    analysts: null,
    risks: [
      "Bond prices fall when interest rates rise.",
      "Over long periods bonds have returned less than shares.",
    ],
  },
  {
    share: 0.2,
    kind: "add",
    title: "More weight in euros",
    instrument: { name: "Iberdrola", ticker: "IBE", isin: "ES0144580Y14" },
    why: "Utilities are the smallest sector here and most of the single stocks are priced in dollars. Adding to a euro utility you already own works on both at once.",
    facts: [
      {
        text: "Iberdrola is listed in Madrid and its shares trade in euros.",
        sourceUrl: "https://www.iberdrola.com",
        sourceTitle: "iberdrola.com",
      },
      {
        text: "The company produces and distributes electricity, with a large share coming from renewable sources.",
        sourceUrl: "https://www.iberdrola.com",
        sourceTitle: "iberdrola.com",
      },
    ],
    analysts: null,
    risks: [
      "Utilities carry a lot of debt, so higher interest rates weigh on them.",
      "Electricity prices and tariffs are set or limited by regulators.",
    ],
  },
  {
    share: 0.15,
    kind: "new-sector",
    title: "Health care beyond one company",
    instrument: null,
    why: "Health care is a small slice of the portfolio and all of it is one company. A sector fund would keep the exposure without depending on a single drug pipeline.",
    facts: [
      {
        text: "Health Care is one of the eleven sectors of the GICS classification, covering pharmaceuticals, biotechnology, equipment and services.",
        sourceUrl: "https://www.msci.com",
        sourceTitle: "msci.com",
      },
    ],
    analysts: null,
    risks: [
      "Drug pricing rules can change the profits of the whole sector at once.",
      "Sector funds are concentrated: a few large companies make up most of them.",
    ],
  },
];

/** As ideias de exemplo repartidas pelo montante pedido; somam-no ao centimo. */
export function demoIdeas(amount: number): Idea[] {
  let left = amount;
  return TEMPLATES.map(({ share, ...idea }, i) => {
    const suggestedAmount = i === TEMPLATES.length - 1 ? cents(left) : Math.round(amount * share);
    left -= suggestedAmount;
    return { ...idea, suggestedAmount };
  });
}

/**
 * As marcas e os relatorios de demonstracao. Comeca com os setores todos
 * preenchidos e um relatorio feito ha tres dias, para a pagina Ideas ter o que
 * mostrar sem ninguem gerar nada.
 */
export class DemoIdeas {
  private tagList: HoldingTag[];
  private readonly reports: IdeaReport[] = [];

  constructor(today: Date, holdings: Holding[]) {
    this.tagList = DEMO_SECTORS.map(({ ticker, sector }) => ({
      ticker,
      sector,
      sectorAuto: true,
      leaving: false,
    }));
    this.reports.push({
      id: "demo-report-1",
      createdAt: daysBefore(today, 3).toISOString(),
      amount: "1000.00",
      diagnosis: diagnose(holdings, this.tagList),
      ideas: demoIdeas(1000),
    });
  }

  tags(): HoldingTag[] {
    return this.tagList.map((t) => ({ ...t }));
  }

  saveTag(ticker: string, patch: { sector?: Sector | null; leaving?: boolean }): HoldingTag | null {
    const tag = this.tagList.find((t) => t.ticker === ticker);
    if (!tag) return null;
    if (patch.sector !== undefined) {
      tag.sector = patch.sector;
      tag.sectorAuto = false;
    }
    if (patch.leaving !== undefined) tag.leaving = patch.leaving;
    return { ...tag };
  }

  /** So preenche os vazios, como a API: uma escolha feita a mao nunca e pisada. */
  autoFill(sectors: { ticker: string; sector: Sector }[]): HoldingTag[] {
    for (const guess of sectors) {
      const tag = this.tagList.find((t) => t.ticker === guess.ticker);
      if (tag && tag.sector === null) {
        tag.sector = guess.sector;
        tag.sectorAuto = true;
      }
    }
    return this.tags();
  }

  summaries(): Pick<IdeaReport, "id" | "createdAt" | "amount">[] {
    return this.reports.map(({ id, createdAt, amount }) => ({ id, createdAt, amount }));
  }

  report(id: string): IdeaReport | null {
    return this.reports.find((r) => r.id === id) ?? null;
  }

  saveReport(body: { amount: number; diagnosis: Diagnosis; ideas: Idea[] }, now: Date): IdeaReport {
    const saved: IdeaReport = {
      id: `demo-report-${this.reports.length + 1}`,
      createdAt: now.toISOString(),
      amount: body.amount.toFixed(2),
      diagnosis: body.diagnosis,
      ideas: body.ideas,
    };
    this.reports.unshift(saved);
    return saved;
  }
}
