import { describe, expect, it } from "vitest";
import { IDEAS_JSON_SCHEMA, IdeasOutputError, parseIdeas } from "./ideas-output";

const fact = (sourceUrl = "https://exemplo.pt/noticia") => ({
  text: "Um facto",
  sourceUrl,
  sourceTitle: "Fonte",
});

const idea = (over: Record<string, unknown> = {}) => ({
  kind: "new-etf",
  title: "Uma ideia",
  instrument: { name: "Um ETF", ticker: "IMAE", isin: "IE00B4K48X80" },
  why: "Porque sim",
  facts: [fact()],
  analysts: null,
  risks: ["Pode cair"],
  suggestedAmount: 100,
  ...over,
});

const ctx = (over: Partial<Parameters<typeof parseIdeas>[1]> = {}) => ({
  amount: 1000,
  leaving: new Set<string>(),
  untagged: new Set<string>(),
  ...over,
});

const parse = (ideas: unknown[], over: Parameters<typeof ctx>[0] = {}) =>
  parseIdeas({ ideas, sectors: [] }, ctx(over)).ideas;

const amounts = (suggested: unknown[], amount = 1000) =>
  parse(suggested.map((suggestedAmount) => idea({ suggestedAmount })), { amount })
    .map((i) => i.suggestedAmount);

describe("parseIdeas: fontes", () => {
  it("descarta factos sem um URL http ou https e mantem os outros", () => {
    const [result] = parse([
      idea({
        facts: [
          fact("javascript:alert(1)"),
          fact("file:///c:/x"),
          fact(""),
          fact("nao e um url"),
          fact("https://"),
          fact("https://a.pt/1"),
          fact("http://b.pt/2"),
        ],
      }),
    ]);

    expect(result.facts.map((f) => f.sourceUrl)).toEqual(["https://a.pt/1", "http://b.pt/2"]);
  });

  it("devolve o URL normalizado, que o backend aceita", () => {
    const [result] = parse([idea({ facts: [fact("  HTTPS://A.pt/x y  ")] })]);

    expect(result.facts[0].sourceUrl).toBe("https://a.pt/x%20y");
  });

  it("descarta um URL comprido demais em vez de o cortar", () => {
    const [result] = parse([
      idea({ facts: [fact(`https://a.pt/${"x".repeat(2000)}`), fact()] }),
    ]);

    expect(result.facts).toHaveLength(1);
  });

  it("analysts com URL invalido passa a null", () => {
    const [bad, good] = parse([
      idea({ analysts: fact("javascript:alert(1)") }),
      idea({ analysts: fact() }),
    ]);

    expect(bad.analysts).toBeNull();
    expect(good.analysts).toEqual(fact());
  });

  it("descarta uma ideia que fica sem factos", () => {
    const result = parse([
      idea({ title: "Sem fontes", facts: [fact("file:///c:/x")], analysts: fact() }),
      idea({ title: "Com fontes" }),
    ]);

    expect(result.map((i) => i.title)).toEqual(["Com fontes"]);
  });
});

describe("parseIdeas: posicoes de saida", () => {
  const add = (ticker: string) =>
    idea({ kind: "add", title: ticker, instrument: { name: "x", ticker, isin: null } });

  it.each([
    ["TTWO", "TTWO_US_EQ"],
    ["ttwo", "TTWO_US_EQ"],
    ["TTWO_US_EQ", "TTWO_US_EQ"],
    ["ASML", "ASMLa_EQ"],
    ["BRK.B", "BRK_B_US_EQ"],
  ])("descarta um reforco de %s quando %s esta de saida", (ticker, held) => {
    const result = parse([add(ticker), add("IBE")], { leaving: new Set([held]) });

    expect(result.map((i) => i.title)).toEqual(["IBE"]);
  });

  it.each(["add", "new-etf", "new-sector", "new-stock"])(
    "descarta uma ideia %s sobre um ticker de saida",
    (kind) => {
      const instrument = { name: "x", ticker: "TTWO", isin: null };
      const result = parse([idea({ kind, instrument }), idea({ title: "fica" })], {
        leaving: new Set(["TTWO_US_EQ"]),
      });

      expect(result.map((i) => i.title)).toEqual(["fica"]);
    }
  );

  it.each([
    ["TTWO.US", "TTWO_US_EQ"],
    ["NASDAQ:TTWO", "TTWO_US_EQ"],
    [" IBE.MC ", "IBEe_EQ"],
  ])("reconhece %s como %s", (ticker, held) => {
    const result = parse([add(ticker), add("MSFT")], { leaving: new Set([held]) });

    expect(result.map((i) => i.title)).toEqual(["MSFT"]);
  });

  it.each([
    ["sem instrumento", null],
    ["sem ticker", { name: "Take-Two", ticker: null, isin: "US8740541094" }],
    ["com um ticker sem simbolo", { name: "Take-Two", ticker: "NASDAQ:", isin: null }],
  ])("descarta um reforco %s, que nao se pode verificar", (_, instrument) => {
    const result = parse([idea({ kind: "add", instrument }), idea({ title: "fica" })]);

    expect(result.map((i) => i.title)).toEqual(["fica"]);
  });

  it("um ETF novo sem ticker fica", () => {
    const instrument = { name: "Um ETF", ticker: null, isin: "IE00B4K48X80" };

    expect(parse([idea({ instrument })], { leaving: new Set(["TTWO_US_EQ"]) })).toHaveLength(1);
  });
});

describe("parseIdeas: limites", () => {
  it("fica com as cinco primeiras ideias validas", () => {
    const result = parse([
      idea({ title: "invalida", facts: [] }),
      ...[1, 2, 3, 4, 5, 6].map((n) => idea({ title: String(n) })),
    ]);

    expect(result.map((i) => i.title)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("corta os textos a 2000 caracteres e os riscos a 6", () => {
    const long = "a".repeat(2500);
    const [result] = parse([
      idea({
        title: long,
        why: long,
        instrument: { name: long, ticker: long, isin: long },
        facts: [{ text: long, sourceUrl: "https://a.pt", sourceTitle: long }],
        analysts: { text: long, sourceUrl: "https://a.pt", sourceTitle: long },
        risks: Array.from({ length: 9 }, () => long),
      }),
    ]);

    const texts = [
      result.title,
      result.why,
      result.instrument?.name,
      result.instrument?.ticker,
      result.instrument?.isin,
      result.facts[0].text,
      result.facts[0].sourceTitle,
      result.analysts?.text,
      result.analysts?.sourceTitle,
      ...result.risks,
    ];
    expect(texts.map((t) => t?.length)).toEqual(texts.map(() => 2000));
    expect(result.risks).toHaveLength(6);
  });

  it("fica com os primeiros 8 factos validos", () => {
    const [result] = parse([
      idea({
        facts: [
          fact("file:///c:/x"),
          ...Array.from({ length: 10 }, (_, n) => fact(`https://a.pt/${n}`)),
        ],
      }),
    ]);

    expect(result.facts.map((f) => f.sourceUrl)).toEqual(
      Array.from({ length: 8 }, (_, n) => `https://a.pt/${n}`)
    );
  });

  it("nao deixa caracteres que a base de dados recusa", () => {
    const [result] = parse([
      idea({ title: `a\u0000b\uD800c`, why: `${"a".repeat(1999)}\u{1F600}` }),
    ]);

    expect(result.title).toBe("abc");
    expect(result.why).toBe("a".repeat(1999));
  });
});

describe("parseIdeas: valores", () => {
  it("negativo, nao finito ou que nao e numero passa a 0", () => {
    expect(amounts([-5, NaN, Infinity, "100", 1e300])).toEqual([0, 0, 0, 0, 0]);
  });

  it("uma soma que cabe no valor fica como esta", () => {
    expect(amounts([600, 400])).toEqual([600, 400]);
    expect(amounts([0.1, 0.2], 0.3)).toEqual([0.1, 0.2]);
  });

  it("uma soma que passa o valor e repartida, arredondada para baixo ao euro", () => {
    expect(amounts([800, 600])).toEqual([571, 428]);
  });

  it("a soma em centimos, como o backend a faz, nunca passa o valor", () => {
    const result = amounts([500.005, 499.995]);
    const cents = result.reduce((sum, v) => sum + Math.round(v * 100), 0);

    expect(cents).toBeLessThanOrEqual(100_000);
  });
});

describe("parseIdeas: forma", () => {
  it.each([null, undefined, "texto", 3, [], {}, { ideas: "x" }])(
    "lanca IdeasOutputError com %j",
    (raw) => {
      expect(() => parseIdeas(raw, ctx())).toThrow(IdeasOutputError);
    }
  );

  it("lanca IdeasOutputError sem nenhuma ideia valida", () => {
    expect(() => parse([])).toThrow(IdeasOutputError);
    expect(() => parse([null, "x", idea({ kind: "sell" }), idea({ title: " " })])).toThrow(
      IdeasOutputError
    );
  });

  it("limpa campos com o tipo errado", () => {
    const [result] = parse([
      idea({ instrument: "IMAE", why: 3, risks: "muitos", extra: "fora" }),
    ]);

    expect(result).toEqual({
      kind: "new-etf",
      title: "Uma ideia",
      instrument: null,
      why: "",
      facts: [fact()],
      analysts: null,
      risks: [],
      suggestedAmount: 100,
    });
  });
});

describe("parseIdeas: setores", () => {
  const sectors = (list: unknown, untagged: string[]) =>
    parseIdeas({ ideas: [idea()], sectors: list }, ctx({ untagged: new Set(untagged) })).sectors;

  it("so devolve tickers por classificar e setores conhecidos, com o ticker da app", () => {
    const result = sectors(
      [
        { ticker: "IBE", sector: "Utilities" },
        { ticker: "aapl_us_eq", sector: "Information Technology" },
        { ticker: "MSFT", sector: "Information Technology" },
        { ticker: "ASML", sector: "Chips" },
        null,
      ],
      ["IBEe_EQ", "AAPL_US_EQ", "ASMLa_EQ"]
    );

    expect(result).toEqual([
      { ticker: "IBEe_EQ", sector: "Utilities" },
      { ticker: "AAPL_US_EQ", sector: "Information Technology" },
    ]);
  });

  it("um simbolo que serve a duas posicoes so vale com o ticker completo", () => {
    const untagged = ["SAN_US_EQ", "SANp_EQ"];

    expect(sectors([{ ticker: "SAN", sector: "Financials" }], untagged)).toEqual([]);
    expect(sectors([{ ticker: "SANp_EQ", sector: "Health Care" }], untagged)).toEqual([
      { ticker: "SANp_EQ", sector: "Health Care" },
    ]);
  });

  it("cada posicao aparece uma vez, e sem sectors a lista e vazia", () => {
    const twice = [
      { ticker: "IBE", sector: "Utilities" },
      { ticker: "IBE", sector: "Energy" },
    ];

    expect(sectors(twice, ["IBEe_EQ"])).toEqual([{ ticker: "IBEe_EQ", sector: "Utilities" }]);
    expect(sectors(undefined, ["IBEe_EQ"])).toEqual([]);
  });
});

describe("IDEAS_JSON_SCHEMA", () => {
  it("pede as ideias e os setores", () => {
    expect(IDEAS_JSON_SCHEMA).toMatchObject({ type: "object", required: ["ideas", "sectors"] });
  });
});
