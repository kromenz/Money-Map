import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DemoUnhandledError, createDemoServer } from "./server";

/**
 * A rede de seguranca do modo de demonstracao.
 *
 * O modo so protege os dados verdadeiros se todos os pedidos passarem por ele.
 * Estes testes leem o codigo: um servico novo que chame o `fetch` do browser,
 * ou um pedido novo que o servidor de demonstracao nao conheca, falha aqui em
 * vez de aparecer numa demonstracao.
 */
const ROOT = path.resolve(__dirname, "../..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const relative = (file: string) => path.relative(ROOT, file).replaceAll("\\", "/");

// O que corre no browser. O que esta em app/api e src/server corre no servidor
// do Next, onde o modo nao existe.
const BROWSER_CODE = [
  ...sources(path.join(ROOT, "src/services")),
  ...sources(path.join(ROOT, "src/components")),
  ...sources(path.join(ROOT, "src/context")),
  ...sources(path.join(ROOT, "src/hooks")),
  ...sources(path.join(ROOT, "app/(app)")),
];

describe("todos os pedidos passam pelo modo de demonstracao", () => {
  it("nenhum codigo do browser chama o fetch directamente", () => {
    const offenders = BROWSER_CODE.filter((file) =>
      /(?<![\w.])fetch\(/.test(readFileSync(file, "utf8"))
    ).map(relative);
    expect(offenders).toEqual([]);
  });

  it("so o cliente `api` fala com a API: ninguem cria outro cliente axios", () => {
    const offenders = BROWSER_CODE.filter((file) =>
      /axios\.(create|get|post|put|delete|patch|request)\(/.test(readFileSync(file, "utf8"))
    ).map(relative);
    expect(offenders).toEqual([]);
  });

  it("o servidor de demonstracao responde a todos os pedidos que os servicos fazem", async () => {
    const calls: { method: string; path: string; from: string }[] = [];

    for (const file of sources(path.join(ROOT, "src/services"))) {
      const code = readFileSync(file, "utf8");
      const from = relative(file);

      // api.get<T>("/caminho" ...) e api.put<T>(`/caminho/${x}` ...)
      for (const m of code.matchAll(/api\.(get|post|put|delete|patch)(?:<[^(]*>)?\(\s*["`]([^"`]+)["`]/g)) {
        calls.push({ method: m[1], path: m[2], from });
      }
      // appFetch("/api/caminho", { method: "POST" ... }): o metodo vem a seguir.
      for (const m of code.matchAll(/appFetch\(\s*["`]([^"`]+)["`]([^;]*)/g)) {
        const method = /method:\s*"(\w+)"/.exec(m[2])?.[1] ?? "GET";
        calls.push({ method, path: m[1], from });
      }
    }

    // Se a leitura do codigo deixar de encontrar pedidos, o teste nao prova nada.
    expect(calls.length).toBeGreaterThan(20);

    const server = createDemoServer({ sleep: async () => {} });
    const unanswered: string[] = [];

    for (const call of calls) {
      // A sessao continua verdadeira em demonstracao (ver goesToDemo).
      if (call.path.startsWith("/auth/")) continue;

      const [pathname] = call.path.replace(/\$\{[^}]*\}/g, "x").split("?");
      try {
        await server.handle({ method: call.method, path: pathname, body: { amount: 100 } });
      } catch (err) {
        if (!(err instanceof DemoUnhandledError)) throw err;
        unanswered.push(`${call.method.toUpperCase()} ${call.path} (${call.from})`);
      }
    }

    expect(unanswered).toEqual([]);
  });

  it("os servicos que a pagina Ideas usa com caminho em variavel tambem tem resposta", async () => {
    // O postToFrontend recebe o caminho por argumento, e a leitura acima nao o
    // ve. Estes dois sao os que ele usa.
    const code = readFileSync(path.join(ROOT, "src/services/ideas.service.ts"), "utf8");
    const paths = [...code.matchAll(/"(\/api\/ideas\/[a-z]+)"/g)].map((m) => m[1]);
    expect(paths.sort()).toEqual(["/api/ideas/classify", "/api/ideas/generate"]);

    const server = createDemoServer({ sleep: async () => {} });
    for (const p of paths) {
      expect((await server.handle({ method: "POST", path: p, body: { amount: 100 } })).status).toBe(200);
    }
  });
});
