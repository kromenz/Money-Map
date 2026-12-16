/** A cor de um ganho ou perda. Zero nao e nenhum dos dois. */
export function toneOf(value: number): string | undefined {
  if (value > 0) return "text-gain";
  if (value < 0) return "text-destructive";
  return undefined;
}
