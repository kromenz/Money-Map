import { describe, it, expect } from "vitest";
import { stepMonth } from "./month-nav";

describe("stepMonth", () => {
  it("anda um mes para cada lado", () => {
    expect(stepMonth(5, 1)).toBe(6);
    expect(stepMonth(5, -1)).toBe(4);
  });

  it("para em Janeiro e em Dezembro, sem mudar de ano", () => {
    expect(stepMonth(0, -1)).toBeNull();
    expect(stepMonth(11, 1)).toBeNull();
  });

  it("sem mes em foco nao ha para onde andar", () => {
    expect(stepMonth(null, 1)).toBeNull();
    expect(stepMonth(null, -1)).toBeNull();
  });
});
