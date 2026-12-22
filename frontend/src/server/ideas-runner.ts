// So do lado servidor. Faz o pedido ao modelo e corre o `claude -p`, um
// processo no PC do utilizador alimentado com texto que vem da web: sem shell,
// pedido no stdin, ferramentas so de leitura da web, uma corrida de cada vez.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { IDEAS_JSON_SCHEMA } from "@/lib/ideas-output";
import { tickerSymbol } from "@/lib/t212-metrics";
import { SECTORS, type Diagnosis, type Sector } from "@/types/ideas";

export type PromptPosition = {
  name: string; ticker: string; isin: string; currency: string;
  sector: Sector | null; weight: number; leaving: boolean;   // weight: da carteira que fica; de hoje se leaving
};

export type RunErrorCode = "busy" | "not-installed" | "not-logged-in" | "timeout" | "failed";

export class IdeasRunError extends Error {
  constructor(readonly code: RunErrorCode, message: string = code) {
    super(message);
    this.name = "IdeasRunError";
  }
}

export const RUN_TIMEOUT_MS = 600_000;

const percent = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;

function positionLine(p: PromptPosition): string {
  const id = [tickerSymbol(p.ticker), p.isin && `ISIN ${p.isin}`, p.currency].filter(Boolean);
  return `- ${p.name} (${id.join(", ")}, sector: ${p.sector ?? "unclassified"}): ${percent(p.weight)}`;
}

function diagnosisLines(d: Diagnosis): string[] {
  const weights = (entries: [string, number][]) =>
    entries.map(([label, weight]) => `${label} ${percent(weight)}`).join(", ");
  return [
    `- Currencies of the staying portfolio: ${weights(d.currencies.map((c) => [c.currency, c.weight]))}.`,
    `- Sector weights of the staying portfolio: ${weights(d.sectors.map((s) => [s.sector, s.weight]))}.`,
    d.missingSectors.length > 0 &&
      `- GICS sectors with no classified position: ${d.missingSectors.join(", ")}.`,
    d.largest &&
      `- Largest position: ${d.largest.label}, ${percent(d.largest.weight)} of the staying portfolio.`,
    d.topThree !== null &&
      `- The three largest positions together: ${percent(d.topThree)} of the staying portfolio.`,
  ].filter((line) => typeof line === "string");
}

export function buildPrompt(input: {
  amount: number; positions: PromptPosition[]; diagnosis: Diagnosis;
}): string {
  const { amount, positions, diagnosis } = input;
  const staying = positions.filter((p) => !p.leaving);
  const leaving = positions.filter((p) => p.leaving);

  return [
    "You are preparing long-term investing ideas for a private investor. Use web search to ground every claim.",
    "",
    "Investor: retail investor resident in Portugal, base currency EUR, long-term horizon, invests monthly through Trading 212.",
    `Amount to invest now: ${amount} EUR.`,
    "",
    "Portfolio that stays (weights are % of the staying portfolio's market value):",
    ...staying.map(positionLine),
    "",
    ...(leaving.length > 0
      ? [
          "Leaving (being sold in full soon, do not suggest adding to them; weights are % of today's portfolio):",
          ...leaving.map(positionLine),
          "",
        ]
      : []),
    "Diagnosis computed by the app:",
    ...diagnosisLines(diagnosis),
    "",
    positions.some((p) => p.sector === null)
      ? 'Classify every position marked "sector: unclassified" into one of the allowed sectors and return it in "sectors", with the ticker as written above.'
      : 'Every position already has a sector: return "sectors" as an empty list.',
    "",
    "Rules:",
    "- Return 3 to 5 ideas that answer the diagnosis (currency concentration, sector concentration, single-position concentration), not what is fashionable this month.",
    '- Idea kinds: "add" (add to a position already held), "new-etf", "new-sector", "new-stock".',
    ...(staying.length > 0
      ? ['- At least one idea must be of kind "add" (adding to a position that stays in the portfolio).']
      : []),
    "- ETFs must be UCITS (an EU retail investor cannot buy US-domiciled ETFs). For an ETF give its yearly cost (TER), roughly what it holds, its currency and whether it accumulates or distributes, as facts.",
    "- Every fact needs the URL of the source where you read it. No source, do not write it.",
    '- Analyst opinion only with a source, and stated as opinion (for example the buy/hold/sell split). If you cannot find one, set "analysts" to null.',
    "- No entry timing, no price targets of your own, no language of certainty.",
    `- Suggest how to split the ${amount} EUR across the ideas in whole euros; the parts must not add up to more than ${amount}.`,
    `- Sectors allowed: ${SECTORS.join(", ")}.`,
    "- Text in English, plain, at most 3 sentences per field.",
  ].join("\n");
}

/**
 * O pedido que so classifica setores, sem ideias. Leva o minimo: o nome, o
 * simbolo e o ISIN de cada posicao por classificar -- nem pesos, nem moedas.
 */
export function buildClassifyPrompt(
  positions: { name: string; ticker: string; isin: string }[]
): string {
  return [
    "Classify each instrument below into exactly one of the allowed sectors.",
    "",
    ...positions.map((p) => {
      const id = [tickerSymbol(p.ticker), p.isin && `ISIN ${p.isin}`].filter(Boolean);
      return `- ${p.name} (${id.join(", ")})`;
    }),
    "",
    "Rules:",
    `- Sectors allowed: ${SECTORS.join(", ")}.`,
    "- For a company use its GICS sector.",
    '- A fund that tracks a broad market index is "Broad ETF"; a fund that tracks one sector takes that sector.',
    '- Use "Other" only for what fits none of them (commodities, bonds, crypto).',
    "- You know most of these already: search the web only for one you do not recognise.",
    '- Return one entry per instrument in "sectors", with the ticker exactly as written above.',
  ].join("\n");
}

// Os argumentos da prova. `--setting-sources project` numa pasta vazia deixa de
// fora os plugins e hooks do utilizador; `--bare` nao serve porque perde o login.
const claudeArgs = (schema: object) => [
  "-p", "--setting-sources", "project",
  "--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch",
  "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence",
  "--output-format", "json", "--json-schema", JSON.stringify(schema),
];

// Com uma chave no ambiente o claude cobrava a API sem avisar, e um URL ou um
// fornecedor alternativo mandava o pedido para outro lado; sem nada disso so
// pode usar o login do utilizador. No Windows os nomes nao distinguem
// maiusculas. O CLAUDE_CONFIG_DIR fica: e onde esta o login.
function loginOnlyEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/^(ANTHROPIC_|CLAUDE_CODE_USE_)/i.test(name)
    )
  ) as NodeJS.ProcessEnv;
}

function startError(err: unknown): IdeasRunError {
  const code = (err as NodeJS.ErrnoException).code;
  return new IdeasRunError(code === "ENOENT" ? "not-installed" : "failed", String(err));
}

/** Espera pelo fim do processo, matando-o no abort ou no fim do prazo. */
function waitForOutput(
  child: ChildProcess, signal: AbortSignal
): Promise<{ exitCode: number | null; stdout: string }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let exited = false;
    let stopped: IdeasRunError | null = null;

    const settle = (exitCode: number | null, error = stopped) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      if (error) reject(error);
      // Junta-se tudo antes de descodificar: um pedaco pode partir um caracter.
      else resolve({ exitCode, stdout: Buffer.concat(chunks).toString("utf8") });
    };

    // Depois de morto so se responde quando ele sair, para a fechadura nao se
    // abrir com o processo ainda vivo. Se ja saiu (um neto a segurar os pipes
    // atrasa o "close"), nao ha mais nada por que esperar.
    const stop = (reason: IdeasRunError) => {
      stopped ??= reason;
      child.kill();
      if (exited) settle(null);
    };
    const onAbort = () => stop(new IdeasRunError("failed", "Cancelled"));
    const timer = setTimeout(() => stop(new IdeasRunError("timeout")), RUN_TIMEOUT_MS);
    signal.addEventListener("abort", onAbort);

    child.stdout?.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr?.on("data", () => {}); // por ler, o pipe enche e o processo para
    child.stdin?.on("error", () => {}); // EPIPE: o fim do processo ja conta a historia
    child.on("exit", () => {
      exited = true;
      if (stopped) settle(null);
    });
    child.on("close", (exitCode: number | null) => settle(exitCode));
    // Um erro depois do kill e o kill a falhar: espera-se na mesma pela saida.
    child.on("error", (err) => {
      if (!stopped) settle(null, startError(err));
    });
  });
}

function readAnswer(exitCode: number | null, stdout: string): unknown {
  let output: { is_error?: unknown; result?: unknown; structured_output?: unknown } = {};
  try {
    output = JSON.parse(stdout) ?? {};
  } catch {
    // Fica vazio: cai no "failed" abaixo.
  }
  if (output.is_error === true && String(output.result).includes("Not logged in")) {
    throw new IdeasRunError("not-logged-in");
  }
  const answer = output.structured_output;
  if (exitCode !== 0 || output.is_error === true || typeof answer !== "object" || answer === null) {
    throw new IdeasRunError("failed", `claude ended with code ${exitCode} and no usable answer`);
  }
  return answer;
}

let running = false;

export async function runClaude(
  prompt: string,
  signal: AbortSignal,
  deps: { spawn: typeof spawn } = { spawn },
  // A forma que a resposta tem de ter; por omissao, a do relatorio de ideias.
  schema: object = IDEAS_JSON_SCHEMA
): Promise<unknown> {
  // Antes de qualquer await, senao duas chamadas passavam as duas.
  if (running) throw new IdeasRunError("busy");
  running = true;
  let folder: string | null = null;
  try {
    // Uma pasta vazia: o claude nao apanha definicoes nem CLAUDE.md de ninguem.
    folder = await mkdtemp(path.join(os.tmpdir(), "money-map-ideas-"));
    if (signal.aborted) throw new IdeasRunError("failed", "Cancelled");

    let child: ChildProcess;
    try {
      child = deps.spawn("claude", claudeArgs(schema), {
        cwd: folder, env: loginOnlyEnv(), shell: false, windowsHide: true,
      });
    } catch (err) {
      throw startError(err);
    }
    const finished = waitForOutput(child, signal);
    child.stdin?.end(prompt, "utf8");

    const { exitCode, stdout } = await finished;
    return readAnswer(exitCode, stdout);
  } finally {
    // No Windows a pasta pode ficar presa um instante depois de o processo sair.
    // Nao a conseguir apagar nao deve esconder o resultado.
    if (folder) {
      await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
        .catch(() => undefined);
    }
    running = false;
  }
}
