import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { readMonthlyRemaining } from "./sheet-remaining";
import { buildFixtureWorkbook } from "../../../backend/src/modules/budget/budget.fixture";

/**
 * A fixture do backend com uma linha "Monthly remaining" acrescentada no fim,
 * como a folha de 2026: tracos nos meses antes de o saldo comecar, um valor
 * escrito a mao no mes de arranque, e formulas a partir dai.
 */
async function withRemaining(
  cells: (number | string | { formula: string; result?: number })[],
  label = "Monthly remaining"
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildFixtureWorkbook()) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  const row = ws.rowCount + 3;
  ws.getCell(row, 2).value = label;
  cells.forEach((v, i) => {
    ws.getCell(row, 3 + i).value = v as ExcelJS.CellValue;
  });
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("readMonthlyRemaining", () => {
  it("le os doze meses da linha Monthly remaining", async () => {
    const file = await withRemaining([
      "-",
      "-",
      "-",
      { formula: "414.62+45.52", result: 460.14 },
      { formula: "G1+F2", result: 1069.59 },
      683.64,
    ]);

    const months = await readMonthlyRemaining(file);

    expect(months).toHaveLength(12);
    expect(months![3]).toBeCloseTo(460.14, 2);
    expect(months![4]).toBeCloseTo(1069.59, 2);
    expect(months![5]).toBeCloseTo(683.64, 2);
  });

  it("deixa a null os meses em que a folha nao tem saldo", async () => {
    // O traco e texto: e a folha a dizer que o saldo ainda nao comecou. Ler
    // isso como zero inventava um mes sem dinheiro nenhum.
    const months = await readMonthlyRemaining(await withRemaining(["-", "-", 100]));
    expect(months!.slice(0, 2)).toEqual([null, null]);
    expect(months![2]).toBe(100);
    expect(months!.slice(3)).toEqual(Array(9).fill(null));
  });

  it("uma formula sem valor em cache fica a null, nao a zero", async () => {
    const months = await readMonthlyRemaining(
      await withRemaining([{ formula: "C1+C2" }, 50])
    );
    expect(months![0]).toBeNull();
    expect(months![1]).toBe(50);
  });

  it("um saldo negativo le-se como negativo", async () => {
    const months = await readMonthlyRemaining(await withRemaining([-325.93]));
    expect(months![0]).toBeCloseTo(-325.93, 2);
  });

  it("devolve null quando a folha nao tem a linha", async () => {
    // E o caso da folha de 2025. Quem chama distingue "nao ha linha" de "ha
    // linha mas este mes esta vazio".
    const file = new Uint8Array(await buildFixtureWorkbook());
    expect(await readMonthlyRemaining(file)).toBeNull();
  });

  it("nao confunde outra linha com um nome parecido", async () => {
    const file = await withRemaining([10, 20], "Monthly remaining notes");
    expect(await readMonthlyRemaining(file)).toBeNull();
  });
});
