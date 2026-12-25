/**
 * The words of the two examples in one of the game's other languages: one file for each language, so that a reader of
 * the language has everything in one place. The English is in exampleNorthPole.ts and exampleCandyCanes.ts.
 *
 * Each language keeps to its own game text: the game's names for its terms, its marks ("25%", straight quotes where the
 * game has them), and its way of addressing a leader.
 */

/**
 * A name, with the grammar the game's sentences read. Its words may hold the forms the game's own names do, split by
 * "|", in the language's order (Polish and Russian: the cases; Italian: the name with its articles).
 */
export interface NameWords {
  words: string;
  gender?: 'masculine' | 'feminine' | 'neuter';
  plural?: true;
  /** languages.ts `ArticleChoice`. */
  article?: 'vowel' | 'none';
}

interface NorthPoleWords {
  /** The short name, "The North Pole", and the long one, "North Pole". */
  civilization: NameWords;
  longName: NameWords;
  adjective: string;
  /** The heading of both histories. */
  history: string;
  article: string;
  dawnOfMan: string;
  leader: NameWords;
  leaderTitle: string;
  leaderLived: string;
  leaderArticle: string;
  /** In the order of LINES in exampleNorthPole.ts. */
  lines: readonly string[];
  ability: string;
  abilityHelp: string;
  /** In the order of CITIES (after the capital, which has the long name) and SPIES in exampleNorthPole.ts. */
  cities: readonly NameWords[];
  spies: readonly NameWords[];
  sleigh: NameWords;
  sleighHelp: string;
  sleighStrategy: string;
  sleighArticle: string;
  flight: NameWords;
  flightHelp: string;
  workshop: NameWords;
  workshopHelp: string;
  workshopStrategy: string;
  workshopArticle: string;
}

interface CandyCanesWords {
  name: NameWords;
  help: string;
  article: string;
}

export interface ExampleWords {
  /** The game's code for the language (languages.ts). */
  code: string;
  northPole: NorthPoleWords;
  candyCanes: CandyCanesWords;
}

/** Names of one gender (and article), for a list. */
export const names = (words: readonly string[], grammar: Omit<NameWords, 'words'> = {}): NameWords[] => words.map((w) => ({ words: w, ...grammar }));
