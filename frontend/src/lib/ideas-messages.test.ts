import { describe, it, expect } from "vitest";
import { ideaErrorMessage } from "./ideas-messages";

describe("ideaErrorMessage", () => {
  it.each([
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
    ["failed", "The report could not be generated. Try again."],
    ["unauthenticated", "Your session has expired. Sign in again and try again."],
    ["forbidden", "Open the app at http://localhost:3000 to generate ideas."],
  ])("%s diz o que fazer", (code, sentence) => {
    expect(ideaErrorMessage(code)).toBe(sentence);
  });

  it.each(["weird-code", "", "toString"])(
    "o codigo desconhecido %j da a frase generica, nunca o codigo cru",
    (code) => {
      expect(ideaErrorMessage(code)).toBe("The report could not be generated. Try again.");
    }
  );
});
