import { describe, expect, it } from "vitest";
import {
  HIDDEN,
  MONTH_LABELS,
  formatAmount,
  formatDay,
  formatEur,
  formatMoney,
  formatPercent,
  formatSignedEur,
  formatSignedPercent,
  monthYearLabel,
} from "./format";

describe("monthYearLabel", () => {
  it("escreve o mes por extenso com o ano", () => {
    expect(monthYearLabel(10, 2026)).toBe("November 2026");
    expect(monthYearLabel(0, 2025)).toBe("January 2025");
  });
});

describe("MONTH_LABELS", () => {
  it("tem 12 meses de JAN a DEC", () => {
    expect(MONTH_LABELS).toHaveLength(12);
    expect(MONTH_LABELS[0]).toBe("JAN");
    expect(MONTH_LABELS[11]).toBe("DEC");
  });
});

describe("formatEur", () => {
  it("formata em euros com locale ingles", () => {
    expect(formatEur(1234.5)).toBe("€1,234.50");
  });

  it("formata negativos", () => {
    expect(formatEur(-42)).toBe("-€42.00");
  });
});

describe("formatAmount", () => {
  it("nao escreve o simbolo da moeda", () => {
    expect(formatAmount(1234.5)).toBe("1,234.50");
  });

  it("mantem sempre duas casas decimais", () => {
    expect(formatAmount(8)).toBe("8.00");
  });

  it("formata negativos", () => {
    expect(formatAmount(-42)).toBe("-42.00");
  });

  it("agrupa os milhares como o formatEur", () => {
    expect(formatAmount(1234567.89)).toBe("1,234,567.89");
  });
});

describe("formatPercent", () => {
  it("formata uma fracao com uma casa decimal", () => {
    expect(formatPercent(0.199)).toBe("19.9%");
  });

  it("devolve travessao quando o valor e nulo", () => {
    expect(formatPercent(null)).toBe("—");
  });
});

describe("valores escondidos", () => {
  it("o formatEur tapa o montante", () => {
    expect(formatEur(1234.5, true)).toBe(HIDDEN);
  });

  it("o formatEur tapa tambem os negativos, sem deixar escapar o sinal", () => {
    expect(formatEur(-42, true)).toBe(HIDDEN);
  });

  it("o formatAmount tapa o montante", () => {
    expect(formatAmount(1234.5, true)).toBe(HIDDEN);
  });

  it("nao tapa nada quando a bandeira e falsa", () => {
    expect(formatEur(8, false)).toBe("€8.00");
    expect(formatAmount(8, false)).toBe("8.00");
  });

  it("a percentagem sobrevive -- e para isso que a opcao existe", () => {
    expect(formatPercent(0.199)).toBe("19.9%");
  });
});

describe("formatSignedEur", () => {
  it("marca os ganhos com mais e deixa o zero sem sinal", () => {
    expect(formatSignedEur(12.5)).toBe("+€12.50");
    expect(formatSignedEur(-12.5)).toBe("-€12.50");
    expect(formatSignedEur(0)).toBe("€0.00");
  });

  it("tapado nao deixa passar nem o sinal", () => {
    expect(formatSignedEur(12.5, true)).toBe(HIDDEN);
    expect(formatSignedEur(-12.5, true)).toBe(HIDDEN);
  });
});

describe("formatSignedPercent", () => {
  it("marca os ganhos com mais", () => {
    expect(formatSignedPercent(0.039)).toBe("+3.9%");
    expect(formatSignedPercent(-0.255)).toBe("-25.5%");
    expect(formatSignedPercent(null)).toBe("—");
  });
});

describe("formatMoney", () => {
  it("escreve o simbolo da moeda do instrumento", () => {
    expect(formatMoney(1364.8, "USD")).toBe("$1,364.80");
    expect(formatMoney(12.5, "EUR")).toBe("€12.50");
  });

  it("sem moeda fica so o numero, sem rebentar", () => {
    expect(formatMoney(12.5, "")).toBe("12.50");
  });
});

describe("formatDay", () => {
  it("so escreve o ano quando nao e o de hoje", () => {
    expect(formatDay("2026-12-05T18:28:11.000Z", "2026-12-16")).toBe("5 Dec");
    expect(formatDay("2025-12-15", "2026-12-16")).toBe("15 Dec 2025");
  });
});
