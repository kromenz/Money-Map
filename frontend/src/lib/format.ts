export const MONTH_LABELS = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
] as const;

// Por extenso, para os sitios onde o mes e titulo ou destino e nao cabecalho de
// coluna. Os dois arrays tem de andar a par: o indice e o mesmo.
export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** "November 2026". O mes e um indice, 0 = Janeiro. */
export function monthYearLabel(monthIndex: number, year: number): string {
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

// Locale fixo (nao o do browser) para o servidor e o cliente formatarem igual.
const eur = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

// Quatro pontos fixos, nao um por digito: o comprimento da mascara nao pode
// contar quantos algarismos o numero tinha, senao esconder deixava de esconder.
export const HIDDEN = "••••";

export function formatEur(value: number, hidden = false): string {
  if (hidden) return HIDDEN;
  return eur.format(value);
}

// Sem simbolo de moeda, mas com o mesmo locale do formatEur para os milhares e
// as decimais nao divergirem. Na grelha o simbolo repetir-se-ia catorze vezes
// por linha e so rouba largura -- a unidade e anunciada uma vez no cabecalho.
const amount = new Intl.NumberFormat("en-IE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatAmount(value: number, hidden = false): string {
  if (hidden) return HIDDEN;
  return amount.format(value);
}

export function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

/** Com "+" nos ganhos: a cor sozinha nao chega para distinguir ganho de perda. */
export function formatSignedEur(value: number, hidden = false): string {
  if (hidden) return HIDDEN;
  return value > 0 ? `+${eur.format(value)}` : eur.format(value);
}

export function formatSignedPercent(value: number | null): string {
  return value !== null && value > 0 ? `+${formatPercent(value)}` : formatPercent(value);
}

/**
 * Um preco na moeda do instrumento. A T212 pode nao mandar a moeda, e o Intl
 * rebenta com um codigo que nao tenha tres letras: ai fica so o numero.
 */
export function formatMoney(value: number, currency: string): string {
  if (!/^[A-Za-z]{3}$/.test(currency)) return amount.format(value);
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  }).format(value);
}

/**
 * "15 Dec", ou "15 Dec 2025" quando o ano nao e o de `today`. Le so o dia do
 * texto, sem o passar por uma hora local.
 */
export function formatDay(iso: string, today: string): string {
  const day = `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? day : `${day} ${iso.slice(0, 4)}`;
}
