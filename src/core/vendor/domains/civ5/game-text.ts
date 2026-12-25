/**
 * Civ V paragraph markup: a general-purpose module, with none of 5CAM's own rules in it. Write a text an author
 * typed with line breaks and blank lines into a Civ V text row as the game's own texts are written: a line break as
 * `[NEWLINE]`, a paragraph break as two, no raw line break left; and read such markup back into typed text, saying
 * when the round trip is not exact.
 */

export class GameTextError extends Error {
  override name = "GameTextError";
}

/** A paragraph break: a U+2029, or a line break, any run of whitespace-only lines, and the next line break. */
const PARAGRAPH = /\u2029|\n[^\S\n]*\n\s*/;
/** Every line-break spelling, as LF (CRLF first, so it is one break); VT and FF are Unicode's mandatory breaks too. */
const BREAKS = /\r\n|[\r\v\f\u0085\u2028]/g;

/** Typed text to the game's markup: `[NEWLINE]` between lines, two between paragraphs. */
export function asGameParagraphs(text: string): string {
  if (typeof text !== "string") throw new GameTextError("text must be a string");
  return text
    .replace(BREAKS, "\n")
    .trim()
    .split(PARAGRAPH)
    .map((p) => p.trim())
    .filter((p) => p !== "")
    .map((p) =>
      p
        .split("\n")
        .map((line) => line.trim())
        .join("[NEWLINE]"),
    )
    .join("[NEWLINE][NEWLINE]");
}

/** The game's markup back to typed text; `exact` says whether writing it again gives the same markup. */
export function fromGameParagraphs(markup: string): { text: string; exact: boolean } {
  if (typeof markup !== "string") throw new GameTextError("markup must be a string");
  const text = markup.split("[NEWLINE]").join("\n");
  return { text, exact: asGameParagraphs(text) === markup };
}
