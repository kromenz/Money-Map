import { describe, it, expect } from "vitest";
import {
  defaultEntryDate,
  entryDateFor,
  excelSerial,
  isEntryDate,
  isoToLocalDate,
  lastDayOfMonth,
  monthOfIso,
} from "./excel-date";
import { localIsoDate } from "./new-year";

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

describe("isEntryDate", () => {
  it("aceita um dia do ano e do mes do pedido", () => {
    expect(isEntryDate("2026-12-16", 2026, 12)).toBe(true);
    expect(isEntryDate("2028-02-29", 2028, 2)).toBe(true);
  });

  it("recusa um dia de outro mes ou de outro ano", () => {
    expect(isEntryDate("2026-11-30", 2026, 12)).toBe(false);
    expect(isEntryDate("2025-12-16", 2026, 12)).toBe(false);
  });

  it("recusa um dia que nao existe", () => {
    expect(isEntryDate("2026-02-29", 2026, 2)).toBe(false);
    expect(isEntryDate("2026-12-32", 2026, 12)).toBe(false);
    expect(isEntryDate("2026-12-00", 2026, 12)).toBe(false);
  });

  it("recusa o que nao e uma data, sem rebentar", () => {
    expect(isEntryDate(undefined, 2026, 12)).toBe(false);
    expect(isEntryDate(null, 2026, 12)).toBe(false);
    expect(isEntryDate(20261216, 2026, 12)).toBe(false);
    expect(isEntryDate(["2026-12-16"], 2026, 12)).toBe(false);
    expect(isEntryDate("16/12/2026", 2026, 12)).toBe(false);
  });
});

describe("entryDateFor", () => {
  it("sem escolha, e hoje no ano actual", () => {
    expect(entryDateFor(null, 2026, "2026-12-16")).toBe("2026-12-16");
  });

  it("sem escolha, e o dia 1 do mes actual noutro ano", () => {
    expect(entryDateFor(null, 2025, "2026-12-16")).toBe("2025-12-01");
  });

  it("a data escolhida ganha", () => {
    expect(entryDateFor("2026-11-03", 2026, "2026-12-16")).toBe("2026-11-03");
  });

  it("uma data escolhida noutro ano nao passa para este", () => {
    expect(entryDateFor("2026-11-03", 2025, "2026-12-16")).toBe("2025-12-01");
  });
});

describe("monthOfIso", () => {
  it("vai de 1 a 12", () => {
    expect(monthOfIso("2026-01-31")).toBe(1);
    expect(monthOfIso("2026-12-01")).toBe(12);
  });
});

describe("isoToLocalDate", () => {
  it("volta ao mesmo dia, nas pontas do ano e nas mudancas de hora", () => {
    for (const iso of ["2026-01-01", "2026-03-29", "2026-10-25", "2026-12-31"]) {
      expect(localIsoDate(isoToLocalDate(iso))).toBe(iso);
    }
  });
});
