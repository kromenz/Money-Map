// Do codigo de erro da geracao para uma frase que diz o que fazer. O codigo cru
// nunca chega ao ecra: um que nao esteja aqui cai na frase generica.
const GENERIC = "The report could not be generated. Try again.";

const MESSAGES = new Map<string, string>([
  ["not-installed", "Claude Code was not found on this PC. Install it and try again."],
  [
    "not-logged-in",
    "Claude Code is not signed in. Run `claude` in a terminal, sign in, and try again.",
  ],
  ["busy", "A report is already being generated."],
  ["timeout", "It took more than ten minutes and was stopped. Try again."],
  [
    "no-positions",
    "There is no portfolio to diagnose: there are no positions, or every position is marked as leaving.",
  ],
  ["invalid-output", "The answer could not be read. Try again."],
  ["failed", GENERIC],
  // Os dois vem do estado HTTP (401 e 403), que a rota manda sem codigo.
  ["unauthenticated", "Your session has expired. Sign in again and try again."],
  ["forbidden", "Open the app at http://localhost:3000 to generate ideas."],
]);

export function ideaErrorMessage(code: string): string {
  return MESSAGES.get(code) ?? GENERIC;
}
