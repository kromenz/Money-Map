/**
 * As partes de um .xlsx resolvidas pelo nome, nao pela posicao.
 *
 * O escritor antigo assumia xl/worksheets/sheet1.xml. Num livro de varios
 * separadores o nome do ficheiro nao diz qual e qual: a ordem dos separadores
 * vem do workbook.xml, e o ficheiro de cada um vem do workbook.xml.rels. A
 * tabela Transactions acha-se pelas relacoes do separador que a tem.
 */

export type SheetPart = {
  /** O nome do separador, como o utilizador o ve. */
  name: string;
  /** O caminho da parte no zip. Ex.: "xl/worksheets/sheet2.xml". */
  path: string;
};

export type WorkbookParts = {
  /** O primeiro separador por ordem, como o parser e o locateCells assumem. */
  grid: SheetPart;
  /** Todos os separadores, pela ordem do workbook.xml. */
  sheets: SheetPart[];
  /** O separador e a parte da tabela Transactions, ou null se o livro nao a tem. */
  transactions: { sheet: SheetPart; tablePath: string } | null;
};

const WORKBOOK = "xl/workbook.xml";
const WORKBOOK_RELS = "xl/_rels/workbook.xml.rels";
const TABLE_NAME = "Transactions";
const TABLE_REL_TYPE = /\/relationships\/table$/;

const decode = (b: Uint8Array) => new TextDecoder().decode(b);

function decodeXmlText(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

/** Os atributos de uma tag de abertura, com os valores ja descodificados. */
function attributesOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) {
    out[m[1]] = decodeXmlText(m[2] ?? m[3] ?? "");
  }
  return out;
}

/** As tags `<name ...>` (abertas ou fechadas em si) do XML. */
function tagsNamed(xml: string, name: string): string[] {
  return xml.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
}

/**
 * Caminho de um alvo de relacao. Um alvo com "/" a frente e absoluto dentro do
 * zip; os outros sao relativos a pasta da parte que tem as relacoes.
 */
function resolveTarget(baseDir: string, target: string): string {
  const joined = target.startsWith("/") ? target.slice(1) : `${baseDir}${target}`;
  const parts: string[] = [];
  for (const segment of joined.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") parts.pop();
    else parts.push(segment);
  }
  return parts.join("/");
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i + 1);
}

/** xl/worksheets/sheet2.xml -> xl/worksheets/_rels/sheet2.xml.rels */
function relsPathOf(path: string): string {
  const i = path.lastIndexOf("/");
  return `${path.slice(0, i + 1)}_rels/${path.slice(i + 1)}.rels`;
}

type Relationship = { id: string; type: string; target: string; external: boolean };

function relationshipsOf(relsXml: string): Relationship[] {
  return tagsNamed(relsXml, "Relationship").map((tag) => {
    const a = attributesOf(tag);
    return {
      id: a.Id ?? "",
      type: a.Type ?? "",
      target: a.Target ?? "",
      external: a.TargetMode === "External",
    };
  });
}

/** O r:id do <sheet>. O prefixo do namespace e quase sempre "r", mas nao tem de ser. */
function relIdOf(attrs: Record<string, string>): string | undefined {
  const key = Object.keys(attrs).find((k) => k.endsWith(":id"));
  return key === undefined ? undefined : attrs[key];
}

function isTransactionsTable(tableXml: string): boolean {
  const tag = tagsNamed(tableXml, "table")[0];
  if (tag === undefined) return false;
  const a = attributesOf(tag);
  return a.name === TABLE_NAME || a.displayName === TABLE_NAME;
}

/**
 * A estrutura do livro: os separadores por ordem, a grelha (o primeiro) e a
 * tabela Transactions, se existir. Lanca se o zip nao tiver o workbook.xml ou
 * nenhum separador -- nao e um .xlsx que se possa escrever.
 */
export function resolveWorkbookParts(files: Record<string, Uint8Array>): WorkbookParts {
  if (!files[WORKBOOK]) throw new Error("O .xlsx nao tem xl/workbook.xml");
  if (!files[WORKBOOK_RELS]) throw new Error("O .xlsx nao tem xl/_rels/workbook.xml.rels");

  const workbookXml = decode(files[WORKBOOK]);
  const rels = relationshipsOf(decode(files[WORKBOOK_RELS]));
  const workbookDir = dirOf(WORKBOOK);

  const sheets: SheetPart[] = [];
  for (const tag of tagsNamed(workbookXml, "sheet")) {
    const a = attributesOf(tag);
    const relId = relIdOf(a);
    const rel = rels.find((r) => r.id === relId);
    if (!rel || rel.external) {
      throw new Error(`O separador "${a.name}" nao tem relacao no workbook.xml.rels`);
    }
    sheets.push({ name: a.name ?? "", path: resolveTarget(workbookDir, rel.target) });
  }
  if (sheets.length === 0) throw new Error("O workbook nao tem nenhum separador");

  let transactions: WorkbookParts["transactions"] = null;
  for (const sheet of sheets) {
    const sheetRels = files[relsPathOf(sheet.path)];
    if (!sheetRels) continue;
    for (const rel of relationshipsOf(decode(sheetRels))) {
      if (rel.external || !TABLE_REL_TYPE.test(rel.type)) continue;
      const tablePath = resolveTarget(dirOf(sheet.path), rel.target);
      const tableXml = files[tablePath];
      if (tableXml && isTransactionsTable(decode(tableXml))) {
        transactions = { sheet, tablePath };
        break;
      }
    }
    if (transactions) break;
  }

  return { grid: sheets[0], sheets, transactions };
}
