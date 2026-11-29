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
