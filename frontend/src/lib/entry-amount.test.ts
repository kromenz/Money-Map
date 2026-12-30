import { describe, it, expect } from "vitest";
import { readEntryAmount } from "./entry-amount";

describe("readEntryAmount", () => {
  it("le o valor com virgula ou com ponto", () => {
    expect(readEntryAmount("12,50")).toEqual({ value: 12.5, valid: true, tooManyDecimals: false });
    expect(readEntryAmount("12.5")).toEqual({ value: 12.5, valid: true, tooManyDecimals: false });
  });

  it("aceita um valor negativo: ha linhas da folha que sao descontos", () => {
    // A Social Security e o IRS vivem em Income com valor negativo.
    expect(readEntryAmount("-148,23")).toEqual({
      value: -148.23,
      valid: true,
      tooManyDecimals: false,
    });
  });

  it("tolera espacos a volta e entre o sinal e o numero", () => {
    expect(readEntryAmount(" - 148,23 ").value).toBe(-148.23);
  });

  it("recusa zero, o campo vazio, um sinal sozinho e o que nao e numero", () => {
    for (const text of ["", "0", "0,00", "-0", "-", "abc", "1e3", "12,5,0"]) {
      expect(readEntryAmount(text).valid, text).toBe(false);
    }
  });

  it("recusa mais de duas casas decimais, e di-lo", () => {
    expect(readEntryAmount("-2,505")).toMatchObject({ valid: false, tooManyDecimals: true });
    expect(readEntryAmount("2.505")).toMatchObject({ valid: false, tooManyDecimals: true });
  });
});
