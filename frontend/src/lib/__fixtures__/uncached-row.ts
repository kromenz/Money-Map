import { unzipSync, zipSync } from "fflate";

/**
 * Copia do livro em que as celulas C..N de uma linha da primeira folha perdem
 * o valor em cache (`<v>`), mantendo a formula. E o que fica de uma formula
 * que nunca foi calculada: o exceljs da-lhe result undefined, e os leitores
 * tratam a linha como sem numeros (cabecalho, ou subtotal que nao se verifica).
 *
 * Um zero em cache (`<v>0</v>`) e outra coisa -- e um valor, e conta.
 */
export function dropRowCache(file: Uint8Array, row: number): Uint8Array {
  const files = unzipSync(file);
  const sheet = "xl/worksheets/sheet1.xml";
  const xml = new TextDecoder().decode(files[sheet]);
  // [^>/]: uma celula vazia (`<c r=".." s=".."/>`) nao tem nada a tirar, e
  // deixa-la casar faria o corpo engolir as celulas seguintes.
  const cell = new RegExp(`(<c\\b[^>/]*\\br="[C-N]${row}"[^>/]*>)([\\s\\S]*?)(</c>)`, "g");
  let touched = 0;
  const out = xml.replace(cell, (_m, open: string, body: string, close: string) => {
    touched += 1;
    return open + body.replace(/<v>[^<]*<\/v>/, "") + close;
  });
  if (touched === 0) throw new Error(`a linha ${row} nao tem celulas C..N`);
  files[sheet] = new TextEncoder().encode(out);
  return zipSync(files);
}
