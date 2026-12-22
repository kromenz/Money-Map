export const DEMO_STORAGE_KEY = "moneymap.demo-mode";

let cached: boolean | null = null;

/**
 * Se esta pagina esta em modo de demonstracao.
 *
 * Le-se uma vez por carregamento e fica fixo ate ao proximo: mudar de modo
 * recarrega sempre a pagina (ver switchDemoMode). Assim nunca ha um ecra com
 * metade dos dados de cada lado -- a cache dos pedidos, os avisos e o estado
 * das paginas nascem todos ja no modo certo.
 *
 * No servidor e sempre falso: o modo e do browser, e la nao ha dados a pedir.
 */
export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  if (cached === null) {
    try {
      cached = window.localStorage.getItem(DEMO_STORAGE_KEY) === "true";
    } catch {
      // Armazenamento bloqueado: nao ha como ligar o modo, fica a app normal.
      cached = false;
    }
  }
  return cached;
}

/** Liga ou desliga o modo e recarrega a pagina, que e quando ele passa a valer. */
export function switchDemoMode(on: boolean): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, String(on));
  } catch {
    return;
  }
  window.location.reload();
}

/**
 * A sessao e a unica coisa que continua verdadeira em demonstracao: entra-se
 * na app com a conta de sempre e so depois se liga o modo.
 */
export function goesToDemo(url: string | undefined, demo: boolean): boolean {
  if (!demo) return false;
  return !(url ?? "").startsWith("/auth/");
}
