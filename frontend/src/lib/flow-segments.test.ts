import { describe, it, expect } from "vitest";
import { flowSegments } from "./flow-segments";

describe("flowSegments", () => {
  it("parte a receita em despesa, poupanca e sobra", () => {
    // Fraccoes exactas em binario, para o toEqual nao tropecar em 0.1999...
    expect(flowSegments(1000, 500, 250)).toEqual({
      expenses: 0.5,
      savings: 0.25,
      leftOver: 0.25,
      overspent: false,
    });
  });

  it("quando se gasta mais do que entra nao ha sobra e a barra reparte a saida", () => {
    expect(flowSegments(1000, 900, 300)).toEqual({
      expenses: 0.75,
      savings: 0.25,
      leftOver: 0,
      overspent: true,
    });
  });

  it("sem receita e sem saida nao ha nada para desenhar", () => {
    expect(flowSegments(0, 0, 0)).toEqual({
      expenses: 0,
      savings: 0,
      leftOver: 0,
      overspent: false,
    });
  });

  it("sem receita mas com despesa conta como gasto a mais", () => {
    expect(flowSegments(0, 200, 0)).toEqual({
      expenses: 1,
      savings: 0,
      leftOver: 0,
      overspent: true,
    });
  });

  it("um reembolso que deixa a despesa negativa conta como zero", () => {
    expect(flowSegments(1000, -50, 0)).toEqual({
      expenses: 0,
      savings: 0,
      leftOver: 1,
      overspent: false,
    });
  });
});
