/**
 * A name that starts with "The" where the game's own sentences put "the" in front of it: the player reads "the The
 * Atlantis Empire". Each area here is one whose names the game's English text files follow with "the {…Name}"; the
 * sentence is the game's. A civilization's short name is not one (the game's own is "The Huns"), nor a leader's name, a
 * technology ("The Wheel") or a natural wonder ("The Grand Mesa"). Other languages: languages.ts `ownArticle`.
 */

import { ownArticle, withoutArticle, quotedName } from '../format';
import { TEXT_GENDERS, type GameLanguage, type TextGender, type TranslatableText } from '../languages';
import { changeText, changeTextColumn } from '../schema/areas';
import { isTweak, textKey, textOf, type Area, type ModComponent, type Translation, type ValidationIssue } from '../types';
import { printable } from './characters';

/** What the player would read, with the name as `n`, in a sentence of the game's own (its text key beside it). */
const SENTENCES: Partial<Record<Area, (n: string) => string>> = {
  unit: (n) => `we get access to the ${n}`, // TXT_KEY_SCIENCESTRATEGY_RESEARCH_MILITARY_UNITS
  building: (n) => `we’ll be able to construct the ${n}`, // TXT_KEY_SCIENCESTRATEGY_TECH_THAT_PROVIDES_SCIENCE_BUILDING_1
  resource: (n) => `allows us to improve the ${n}`, // TXT_KEY_TECHSTRATEGY_RESOURCE
  improvement: (n) => `You have plundered 10 Gold from the ${n}`, // TXT_KEY_MISC_PLUNDERED_GOLD_FROM_IMP
  promotion: (n) => `Grants the ${n} Promotion`, // TXT_KEY_FREE_PROMOTION_FROM_TECH
  era: (n) => `has entered the ${n}`, // TXT_KEY_NTFN_PLAYER_ERA
  leagueProject: (n) => `The ${n} project has been completed`, // TXT_KEY_NOTIFICATION_LEAGUE_PROJECT_COMPLETE_TT
  leagueName: (n) => `The ${n} is now in session`, // TXT_KEY_NOTIFICATION_LEAGUE_VOTES_NEEDED_TT
};
/** A civilization's full name (CvPlayer.cpp 3009) and its adjective (a city-state's too), texts of their own. */
const FULL_NAME = (n: string) => `The flame of the ${n}, once extinguished, burns again`; // TXT_KEY_NOTIFICATION_CIV_RESURRECTED
const ADJECTIVE = (n: string) => `a sneak attack against the ${n} city`; // TXT_KEY_INTRIGUE_SNEAK_ATTACK_ARMY_AGAINST_KNOWN_CITY_KNOWN

/** An item's name as the game gets it: a new item's, or a change's new one ('' when it gives none). */
const nameOf = (c: ModComponent) => (isTweak(c) ? changeText(c, 'name') : c.name).trim();

export function nameArticleIssues(c: ModComponent): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const check = (field: string, what: string, words: string, sentence: ((n: string) => string) | undefined) => {
    const own = ownArticle(words);
    if (!own || !sentence) return;
    out.push({
      severity: 'warning',
      componentId: c.id,
      field,
      message: `${quotedName(printable(c.name))}: its ${what} starts with “${own}”, but the game’s sentences put “the” in front of it. The player would read “${printable(sentence(words.trim()), 120)}”. Make it “${printable(withoutArticle(words), 60)}”.`,
    });
  };
  if (c.area === 'civilization') check(textKey('Description'), 'full name', textOf(c, 'Description'), FULL_NAME);
  if (c.area === 'civilization' || c.area === 'cityState') check(textKey('Adjective'), 'adjective', textOf(c, 'Adjective'), ADJECTIVE);
  const column = isTweak(c) ? changeTextColumn(c.area, 'name') : undefined;
  check(column ? textKey(column) : 'name', 'name', nameOf(c), SENTENCES[c.area]);
  return out;
}

/** What is wrong with the article a translated name starts with, in one language, or undefined. */
export function translatedArticleProblem(c: ModComponent, text: TranslatableText, t: Translation, language: GameLanguage): string | undefined {
  const full = c.area === 'civilization' ? textOf(c, 'Description').trim() : '';
  if (!text.name || !language.ownArticle || (text.of.trim() !== nameOf(c) && (full === '' || text.of.trim() !== full))) return undefined;
  const { code } = language;
  // Its first form, of a name given in several ("Pôle|Pôles").
  const words = (t.words[code] ?? '').split('|')[0]!.trim();
  const starts = language.ownArticle.starts.exec(words)?.[0];
  if (!starts) return undefined;
  const gender = (TEXT_GENDERS as readonly string[]).includes(t.gender?.[code] ?? '') ? (t.gender![code] as TextGender) : undefined;
  const added = language.ownArticle.before(c.area, { gender, article: t.article?.[code], plural: t.plural?.[code] === true });
  if (!added) return undefined;
  return `its ${language.name} name starts with “${starts.trim()}”, but the game’s ${language.name} sentences put an article in front of it. The player would read “${added}${added.endsWith('’') ? '' : ' '}${printable(words, 60)}”. Leave “${starts.trim()}” out.`;
}
