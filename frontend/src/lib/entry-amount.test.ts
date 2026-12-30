import { describe, it, expect } from "vitest";
import { isDeductionRow, readEntryAmount, signedEntryAmount } from "./entry-amount";

const months = (...values: number[]) =>
  Array.from({ length: 12 }, (_, i) => (values[i] ?? 0).toFixed(2));

describe("isDeductionRow", () => {
  it("uma linha com os meses negativos e um desconto", () => {
    expect(isDeductionRow({ months: months(-295.16, -295.16, -84.58) })).toBe(true);
  });

  it("uma linha de valores positivos nao e", () => {
    expect(isDeductionRow({ months: months(2450, 2450, 2450) })).toBe(false);
  });

  it("um mes positivo lancado por engano nao muda o que a linha e", () => {
    // Foi o que aconteceu: onze meses de Social Security negativos e um +154
    // em dezembro, do lancamento que devia ter subtraido.
    expect(isDeductionRow({ months: months(-308, -308, -308, 154) })).toBe(true);
  });

  it("uma linha ainda sem valores nao se adivinha", () => {
    expect(isDeductionRow({ months: months() })).toBe(false);
  });

  it("um reembolso num mes nao faz de uma despesa um desconto", () => {
    expect(isDeductionRow({ months: months(72, 68, -12) })).toBe(false);
  });
});

describe("signedEntryAmount", () => {
  it("numa linha de desconto o valor escrito sai negativo", () => {
    expect(signedEntryAmount(154, true)).toBe(-154);
  });

  it("e quem ja escreveu o menos nao o ve trocado", () => {
    expect(signedEntryAmount(-154, true)).toBe(-154);
  });

  it("nas outras linhas o valor fica como foi escrito", () => {
    expect(signedEntryAmount(154, false)).toBe(154);
    expect(signedEntryAmount(-12, false)).toBe(-12);
  });
});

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
