// As imagens que a app da Trading 212 usa. O endereco nao esta documentado:
// pode deixar de responder, e por isso o ecra tem sempre a inicial de reserva.
const SOURCE = "https://trading212equities.s3.eu-central-1.amazonaws.com";
const DAY_S = 24 * 60 * 60;
const MONTH_S = 30 * DAY_S;

/**
 * O logo de um titulo, pelo ticker da T212.
 *
 * Passa por aqui e nao direto do browser para a fonte ser pedida uma vez por
 * mes e nao a cada visita. O ticker vai na query e nao no caminho: o rewrite de
 * /api/:path* no next.config.js corre antes das rotas dinamicas e mandava
 * /api/logo/[ticker] para o backend.
 */
export async function GET(request: Request) {
  const ticker = new URL(request.url).searchParams.get("ticker") ?? "";
  // So o alfabeto dos tickers: o valor vai para um endereco.
  if (!/^[A-Za-z0-9_]{1,40}$/.test(ticker)) return new Response(null, { status: 400 });

  try {
    const res = await fetch(`${SOURCE}/${ticker}.png`, {
      cache: "force-cache",
      next: { revalidate: MONTH_S },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      // A fonte responde 403 a um titulo que nao tem. O browser lembra-se um
      // dia, para nao voltar a perguntar a cada pagina.
      return new Response(null, {
        status: 404,
        headers: { "cache-control": `public, max-age=${DAY_S}` },
      });
    }

    return new Response(await res.arrayBuffer(), {
      headers: {
        "content-type": "image/png",
        "cache-control": `public, max-age=${MONTH_S}`,
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    // Sem rede ou sem resposta a tempo: nao se guarda, a proxima tenta outra vez.
    return new Response(null, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
