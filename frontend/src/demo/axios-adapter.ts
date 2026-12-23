import { AxiosError, type AxiosAdapter, type AxiosResponse } from "axios";
import { demoServer } from "./server";

type Server = ReturnType<typeof demoServer>;

// Quando o adaptador corre, o axios ja transformou o corpo em texto JSON. Um
// FormData (um ficheiro a importar) nao tem leitura util aqui e segue vazio.
function parseBody(data: unknown): unknown {
  if (typeof data !== "string") return undefined;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

/**
 * Responde a um pedido do cliente `api` com o servidor de demonstracao, em vez
 * de o mandar para a rede. Respeita o validateStatus do pedido, para um 503 ou
 * um 422 chegarem a quem chamou da mesma maneira que chegariam da API.
 */
export function demoAdapter(server: Server = demoServer()): AxiosAdapter {
  return async (config) => {
    const { status, data } = await server.handle({
      method: config.method ?? "get",
      path: config.url ?? "",
      query: config.params,
      body: parseBody(config.data),
      signal: config.signal as AbortSignal | undefined,
    });

    const response: AxiosResponse = {
      data,
      status,
      statusText: "",
      headers: {},
      config,
    };

    const valid = config.validateStatus ?? ((s: number) => s >= 200 && s < 300);
    if (valid(status)) return response;

    throw new AxiosError(
      `Request failed with status code ${status}`,
      status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
      config,
      null,
      response
    );
  };
}
