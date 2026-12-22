import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IDEAS_JSON_SCHEMA } from "@/lib/ideas-output";
import { SECTORS, type Diagnosis } from "@/types/ideas";
import {
  buildPrompt, IdeasRunError, runClaude, RUN_TIMEOUT_MS, type PromptPosition,
} from "./ideas-runner";

const positions: PromptPosition[] = [
  { name: "Microsoft", ticker: "MSFT_US_EQ", isin: "US5949181045", currency: "USD",
    sector: "Information Technology", weight: 0.9957, leaving: false },
  { name: "ASML", ticker: "ASMLa_EQ", isin: "", currency: "EUR",
    sector: null, weight: 0.0043, leaving: false },
  { name: "Take-Two", ticker: "TTWO_US_EQ", isin: "US8740541094", currency: "USD",
    sector: null, weight: 0.614, leaving: true },
];

const diagnosis: Diagnosis = {
  currencies: [{ currency: "USD", weight: 0.971 }, { currency: "EUR", weight: 0.029 }],
  sectors: [
    { sector: "Information Technology", weight: 0.882 },
    { sector: "Unclassified", weight: 0.118 },
  ],
  missingSectors: ["Energy", "Utilities"],
  largest: { label: "Microsoft", weight: 0.9957 },
  topThree: 0.999,
  leaving: [{ ticker: "TTWO_US_EQ", label: "Take-Two", shareOfToday: 0.614 }],
};

describe("buildPrompt", () => {
  const prompt = buildPrompt({ amount: 750, positions, diagnosis });

  it("escreve cada posicao com o simbolo, o ISIN e o peso com uma casa", () => {
    expect(prompt).toContain("- Microsoft (MSFT, ISIN US5949181045, USD, sector: Information Technology): 99.6%");
    expect(prompt).toContain("- ASML (ASML, EUR, sector: unclassified): 0.4%");
    expect(prompt).toContain("- Take-Two (TTWO, ISIN US8740541094, USD, sector: unclassified): 61.4%");
    expect(prompt).not.toContain("_EQ");
  });

  it("poe a posicao de saida depois das que ficam, como saida", () => {
    expect(prompt.indexOf("Leaving (")).toBeGreaterThan(prompt.indexOf("- ASML"));
    expect(prompt.indexOf("- Take-Two")).toBeGreaterThan(prompt.indexOf("Leaving ("));
  });

  it("diz o investidor, a regra UCITS, os setores e o diagnostico", () => {
    for (const piece of ["UCITS", "Portugal", "EUR", "750 EUR", SECTORS.join(", "),
      "USD 97.1%, EUR 2.9%", "Information Technology 88.2%, Unclassified 11.8%",
      "Energy, Utilities", "Microsoft, 99.6%", "99.9%", '"sectors"']) {
      expect(prompt).toContain(piece);
    }
  });

  it("so exige um reforco quando ha posicoes que ficam", () => {
    const rule = 'At least one idea must be of kind "add"';
    expect(prompt).toContain(rule);
    const none = buildPrompt({ amount: 750, positions: positions.filter((p) => p.leaving), diagnosis });
    expect(none).not.toContain(rule);
  });

  it("nao pede classificacao quando todas tem setor", () => {
    const all = buildPrompt({ amount: 750, positions: [positions[0]], diagnosis });
    expect(all).toContain('return "sectors" as an empty list');
    expect(all).not.toContain("Leaving (");
  });

  it("so tem numeros vindos do peso, do valor a investir e do diagnostico", () => {
    const rest = prompt
      .replace(/ISIN [A-Z0-9]+/g, "")
      // Os numeros fixos do texto.
      .replace("Trading 212", "")
      .replace("3 to 5 ideas", "")
      .replace("at most 3 sentences", "");
    expect(rest.match(/\d+(\.\d+)?/g)?.sort()).toEqual(
      ["750", "750", "750", // o valor a investir
        "99.6", "0.4", "61.4", // os pesos
        "97.1", "2.9", "88.2", "11.8", "99.6", "99.9"].sort() // o diagnostico
    );
  });
});

type Child = EventEmitter & {
  stdin: EventEmitter & { end: ReturnType<typeof vi.fn> };
  stdout: EventEmitter;
  stderr: EventEmitter;
  kill: ReturnType<typeof vi.fn>;
};

/** Um spawn falso; `started` resolve quando o processo "arranca". */
function fake() {
  const child = Object.assign(new EventEmitter(), {
    stdin: Object.assign(new EventEmitter(), { end: vi.fn() }),
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    kill: vi.fn(() => {
      child.emit("exit", null);
      child.emit("close", null);
      return true;
    }),
  }) as Child;
  let announce: () => void;
  const started = new Promise<void>((resolve) => (announce = resolve));
  const spawnFake = vi.fn((_cmd: string, _args: string[], _options: { cwd: string; env?: NodeJS.ProcessEnv }) => {
    announce();
    return child;
  });
  return { child, started, spawnFake, deps: { spawn: spawnFake as unknown as typeof spawn } };
}

function finish(child: Child, stdout: string | Buffer[], code = 0) {
  for (const chunk of typeof stdout === "string" ? [Buffer.from(stdout)] : stdout) {
    child.stdout.emit("data", chunk);
  }
  child.emit("exit", code);
  child.emit("close", code);
}

const good = JSON.stringify({ is_error: false, result: "{}", structured_output: { ideas: [] } });
const signal = () => new AbortController().signal;

/** Arranca uma corrida; o `error` apanha logo a rejeicao. */
async function start(sig = signal()) {
  const f = fake();
  const run = runClaude("o pedido", sig, f.deps);
  const error = run.then(() => null, (e: IdeasRunError) => e);
  await f.started;
  return { ...f, run, error };
}

/** A fechadura ficou livre: a corrida seguinte arranca e acaba. */
async function expectFree() {
  const next = await start();
  finish(next.child, good);
  await expect(next.run).resolves.toEqual({ ideas: [] });
}

describe("runClaude", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("corre o claude sem shell, com o pedido no stdin e numa pasta temporaria", async () => {
    const { child, spawnFake, run } = await start();
    const [command, args, options] = spawnFake.mock.calls[0];
    expect(command).toBe("claude");
    expect(args).toEqual([
      "-p", "--setting-sources", "project",
      "--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch",
      "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence",
      "--output-format", "json", "--json-schema", JSON.stringify(IDEAS_JSON_SCHEMA),
    ]);
    expect(options).toMatchObject({ shell: false });
    expect(args.join(" ")).not.toContain("o pedido");
    expect(child.stdin.end).toHaveBeenCalledWith("o pedido", "utf8");
    expect(path.dirname(options.cwd)).toBe(path.resolve(os.tmpdir()));
    expect(existsSync(options.cwd)).toBe(true);
    finish(child, good);
    await run;
    expect(existsSync(options.cwd)).toBe(false);
  });

  it("passa o ambiente do servidor sem as chaves nem os desvios da API", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-segredo");
    // No Windows os nomes nao distinguem maiusculas: esta grafia tambem chegava.
    vi.stubEnv("Anthropic_Auth_Token", "segredo");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://exemplo.pt");
    vi.stubEnv("CLAUDE_CODE_USE_BEDROCK", "1");
    vi.stubEnv("MONEY_MAP_OUTRA", "fica");
    const { child, spawnFake, run } = await start();
    try {
      const env = spawnFake.mock.calls[0][2].env!;
      // So nomes: uma falha nao pode escrever o ambiente da maquina.
      expect(Object.keys(env).filter((k) => /^(ANTHROPIC_|CLAUDE_CODE_USE_)/i.test(k))).toEqual([]);
      expect(env.MONEY_MAP_OUTRA).toBe("fica");
    } finally {
      finish(child, good);
      await run;
    }
  });

  it("devolve o structured_output, mesmo com um caracter partido entre pedacos", async () => {
    const { child, run } = await start();
    const bytes = Buffer.from(JSON.stringify({ is_error: false, structured_output: { a: "ação €" } }));
    const cut = bytes.indexOf(Buffer.from("€")) + 1;
    finish(child, [bytes.subarray(0, cut), bytes.subarray(cut)]);
    await expect(run).resolves.toEqual({ a: "ação €" });
  });

  it.each([
    ["not-logged-in", JSON.stringify({ is_error: true, result: "Not logged in · Please run /login" }), 1],
    ["failed", JSON.stringify({ is_error: true, result: "API Error" }), 0],
    ["failed", good, 1],
    ["failed", "isto nao e JSON", 0],
    ["failed", "null", 0],
    ["failed", JSON.stringify({ is_error: false, result: "{}" }), 0],
  ])("da %s com a saida %s (codigo %i)", async (code, stdout, exit) => {
    const { child, spawnFake, error } = await start();
    finish(child, stdout, exit);
    expect(await error).toBeInstanceOf(IdeasRunError);
    expect((await error)?.code).toBe(code);
    expect(existsSync(spawnFake.mock.calls[0][2].cwd)).toBe(false);
    await expectFree();
  });

  it.each([["ENOENT", "not-installed"], ["EACCES", "failed"]])(
    "erro %s no arranque da %s",
    async (errno, code) => {
      const { child, error } = await start();
      child.emit("error", Object.assign(new Error("spawn claude"), { code: errno }));
      child.emit("close", -1);
      expect((await error)?.code).toBe(code);
      await expectFree();
    }
  );

  it("um spawn que rebenta logo tambem liberta a fechadura", async () => {
    const boom = (() => {
      throw Object.assign(new Error("spawn"), { code: "ENOENT" });
    }) as unknown as typeof spawn;
    await expect(runClaude("o pedido", signal(), { spawn: boom })).rejects.toMatchObject({
      code: "not-installed",
    });
    await expectFree();
  });

  it("mata o processo ao fim do prazo", async () => {
    vi.useFakeTimers();
    const { child, error } = await start();
    await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS - 1);
    expect(child.kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect((await error)?.code).toBe("timeout");
    vi.useRealTimers();
    await expectFree();
  });

  it("acaba no prazo mesmo que o close nunca venha depois do exit", async () => {
    vi.useFakeTimers();
    const { child, error } = await start();
    child.emit("exit", 0);
    child.kill.mockImplementation(() => false);
    await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS);
    expect((await error)?.code).toBe("timeout");
  });

  it("abortar mata o processo e so liberta a fechadura quando ele sai", async () => {
    const controller = new AbortController();
    const { child, spawnFake, error } = await start(controller.signal);
    child.kill.mockImplementation(() => true);
    controller.abort();
    expect(child.kill).toHaveBeenCalledTimes(1);
    await expect(runClaude("outro", signal(), fake().deps)).rejects.toMatchObject({ code: "busy" });
    child.emit("exit", null);
    expect((await error)?.code).toBe("failed");
    expect(existsSync(spawnFake.mock.calls[0][2].cwd)).toBe(false);
    await expectFree();
  });

  it("um signal ja abortado nao arranca processo nenhum", async () => {
    const f = fake();
    await expect(runClaude("o pedido", AbortSignal.abort(), f.deps)).rejects.toBeInstanceOf(IdeasRunError);
    expect(f.spawnFake).not.toHaveBeenCalled();
    await expectFree();
  });

  it("uma segunda chamada enquanto a primeira corre da busy", async () => {
    const first = await start();
    const second = fake();
    await expect(runClaude("outro", signal(), second.deps)).rejects.toMatchObject({ code: "busy" });
    expect(second.spawnFake).not.toHaveBeenCalled();
    finish(first.child, good);
    await first.run;
    await expectFree();
  });
});
