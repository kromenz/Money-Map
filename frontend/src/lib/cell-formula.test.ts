import { describe, it, expect } from "vitest";
import { evaluateFormula } from "./cell-formula";

const cells: Record<string, number> = { N50: 732.81, N57: 400, N95: 819.9, M98: 1014.17, N47: 1, N48: 2 };
const lookup = (ref: string) => (ref in cells ? cells[ref] : null);

describe("evaluateFormula", () => {
  it("faz a conta da linha Monthly remaining", () => {
    expect(evaluateFormula("N50-N57-N95+M98-(N47+N48)", lookup)).toBeCloseTo(524.08, 6);
  });

  it("le numeros escritos a mao, com e sem casas decimais", () => {
    expect(evaluateFormula("414.62+45.52-40+.5", lookup)).toBeCloseTo(420.64, 6);
  });

  it("respeita a precedencia e o menos unario", () => {
    expect(evaluateFormula("-2+3*4/(1+1)", lookup)).toBe(4);
  });

  it("aceita referencias absolutas, espacos e o = inicial", () => {
    expect(evaluateFormula("= $N$57 - N$47", lookup)).toBe(399);
  });

  it("uma etiqueta N(\"...\") vale zero, mesmo com aspas e parenteses la dentro", () => {
    expect(evaluateFormula('10+N("acerto ""x"" (a)")+5', lookup)).toBe(15);
  });

  it("devolve null no que nao sabe fazer, em vez de adivinhar", () => {
    for (const f of ["SUM(N47:N48)", "Z1+1", "1/0", "1+", "(1", "1 2", "Outra!A1", "", "50%", "2^3"]) {
      expect(evaluateFormula(f, lookup)).toBeNull();
    }
  });
});
