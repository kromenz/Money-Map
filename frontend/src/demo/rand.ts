/**
 * Um numero entre 0 e 1 que so depende do texto dado.
 *
 * Os dados de demonstracao tem de ser sempre os mesmos: com Math.random, duas
 * capturas de ecra da mesma pagina mostravam numeros diferentes, e um teste
 * nao tinha o que comparar.
 */
export function rand(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Ao centimo: as somas em binario deixam 14.950000000000001. */
export function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** YYYY-MM-DD na hora local, como o resto da app le as datas. */
export function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function daysBefore(date: Date, days: number): Date {
  const out = new Date(date);
  out.setDate(out.getDate() - days);
  return out;
}
