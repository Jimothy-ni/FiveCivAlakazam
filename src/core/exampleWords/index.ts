/** The examples' words in the game's nine other languages, as the translations of an item (types.ts `Translation`). */

import type { Translation } from '../types';
import { chinese } from './zh';
import { french } from './fr';
import { german } from './de';
import { italian } from './it';
import { japanese } from './ja';
import { korean } from './ko';
import { polish } from './pl';
import { russian } from './ru';
import { spanish } from './es';
import type { ExampleWords, NameWords } from './types';

/** In the order the game lists them (languages.ts). */
export const EXAMPLE_WORDS: readonly ExampleWords[] = [french, german, spanish, italian, polish, russian, japanese, korean, chinese];

/** One text's translations, under every key the item writes the same English to (its name, and its name in the Civilopedia). */
export function translated(keys: readonly string[], of: string, pick: (words: ExampleWords) => string | NameWords | undefined): Translation[] {
  // The app keeps the English as its box holds it, with line breaks.
  const english = of.replace(/\[NEWLINE\]/g, '\n');
  const words: Record<string, string> = {};
  const gender: Record<string, string> = {};
  const plural: Record<string, boolean> = {};
  const article: Record<string, string> = {};
  for (const language of EXAMPLE_WORDS) {
    const found = pick(language);
    if (found === undefined) throw new Error(`no ${language.code} words for "${of}"`);
    const name: NameWords = typeof found === 'string' ? { words: found } : found;
    words[language.code] = name.words;
    if (name.gender) gender[language.code] = name.gender;
    if (name.plural) plural[language.code] = true;
    if (name.article) article[language.code] = name.article;
  }
  const some = (record: object) => Object.keys(record).length > 0;
  return keys.map((key) => ({ key, of: english, words, ...(some(gender) ? { gender } : {}), ...(some(plural) ? { plural } : {}), ...(some(article) ? { article } : {}) }));
}
