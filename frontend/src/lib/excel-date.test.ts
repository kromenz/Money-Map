import { describe, it, expect } from "vitest";
import { defaultEntryDate, excelSerial, lastDayOfMonth } from "./excel-date";

describe("excelSerial", () => {
  it("converte uma data recente", () => {
    expect(excelSerial("2026-12-15")).toBe(46371);
  });

  it("conta o 29 de fevereiro de 1900 que o Excel inventa", () => {
    // O Excel julga que 1900 foi bissexto: a partir de 1 de marco de 1900 os
    // numeros vao um a frente das contas verdadeiras.
    expect(excelSerial("1900-03-01")).toBe(61);
    expect(excelSerial("1900-02-28")).toBe(59);
    expect(excelSerial("1900-01-01")).toBe(1);
  });

  it("recusa o que nao e uma data", () => {
    expect(() => excelSerial("2026-13-01")).toThrow();
    expect(() => excelSerial("2026-02-30")).toThrow();
    expect(() => excelSerial("15/12/2026")).toThrow();
    expect(() => excelSerial("1899-12-31")).toThrow();
  });
});

describe("defaultEntryDate", () => {
  it("e hoje quando o mes e o de hoje", () => {
    expect(defaultEntryDate(2026, 12, "2026-12-15")).toBe("2026-12-15");
  });

  it("e o dia 1 noutro mes", () => {
    expect(defaultEntryDate(2026, 11, "2026-12-15")).toBe("2026-11-01");
  });

  it("e o dia 1 no mesmo mes de outro ano", () => {
    expect(defaultEntryDate(2025, 12, "2026-12-15")).toBe("2025-12-01");
  });

  it("e o dia 1 com um hoje que nunca bate", () => {
    expect(defaultEntryDate(2026, 3, "0000-00-00")).toBe("2026-03-01");
  });
});

describe("lastDayOfMonth", () => {
  it("fevereiro de um ano bissexto", () => {
    expect(lastDayOfMonth(2028, 2)).toBe("2028-02-29");
  });

  it("fevereiro de um ano comum", () => {
    expect(lastDayOfMonth(2026, 2)).toBe("2026-02-28");
  });

  it("meses de 30 e 31 dias", () => {
    expect(lastDayOfMonth(2026, 9)).toBe("2026-09-30");
    expect(lastDayOfMonth(2026, 12)).toBe("2026-12-31");
  });
});
