/**
 * An item's words in the game's other languages (src/core/languages.ts): each problem is a
 * warning on the text in question in the item's "Other languages" section (key `translations#<role>`), since the mod
 * still loads and the player sees the English instead, or words that may no longer fit.
 *
 * - A translation of a text the item no longer writes (a list row taken out, a box emptied): never written.
 * - A text whose English changed since it was translated: its translation is still written, and may no longer fit.
 * - Texts of one English translated differently (each written as it is, the section showing one): choose one.
 * - Words in a language the game does not ship (a hand edit): never shown.
 * - Value parts in braces ({1_Num}, {TXT_KEY_…}) that differ from the English's, both as the game is given them: the
 *   game fills in only what it passes. Softer: its icons, colours and line breaks differ from the English's.
 * - An advisor's advice longer than the game has room for: an error, since the game ends for a player in that language.
 * - A character the file cannot hold (./characters.ts), dropped when written.
 */

import { quotedName } from '../format';
import type { ModProject, Translation, ValidationIssue } from '../types';
import type { GeneratedMod } from '../generate';
import { GAME_LANGUAGES, gameLanguage, markupDifferences, samePlaceholders, shaped, textPlaceholders, translationState, translationVariants } from '../languages';
import { itemTranslatables, translationsPlace } from '../translationTexts';
import { characterProblem, printable } from './characters';
import { translatedArticleProblem } from './nameArticles';
import { ADVICE_BYTES } from './validateAiLeaning';

/** The key of an item's "Other languages" section: where its translations' problems are shown, `#<role>` for one text. */
const TRANSLATIONS_FIELD = 'translations';

const LANGUAGE_NAMES = GAME_LANGUAGES.map((l) => l.name).join(', ');

/** Whether a text is an advisor's advice, by its keys (a new leaning's and a changed strategy's). */
const isAdvice = (keys: readonly string[]) => keys.some((k) => /advisor_?counsel/i.test(k));

/** A translation's words in words: "French “Allez”, German “Geh”". */
function variantWords(t: Translation): string {
  return Object.entries(t.words)
    .filter(([code, w]) => gameLanguage(code) && w.trim() !== '')
    .map(([code, w]) => `${gameLanguage(code)!.name} “${printable(w.replace(/\n+/g, ' '), 40)}”`)
    .join(', ') || 'only words in a language the game does not have';
}

export function validateTranslations(project: ModProject, generated: GeneratedMod | undefined, issues: ValidationIssue[]): void {
  for (const c of project.components) {
    const list = c.translations ?? [];
    if (!list.some((t) => Object.values(t.words).some((w) => w.trim() !== ''))) continue;
    // A project or item that cannot be generated has errors of its own; its texts cannot all be known, so nothing is said.
    const texts = itemTranslatables(c, generated);
    if (!texts) continue;
    const state = translationState(list, texts);
    const place = translationsPlace(c);
    const warn = (key: string, message: string) =>
      issues.push({ severity: 'warning', componentId: c.id, field: `${TRANSLATIONS_FIELD}#${key}`, message: `${quotedName(printable(c.name))}: ${message}` });
    const quote = (words: string) => `“${printable(words.replace(/\n+/g, ' '), 50)}”`;
    for (const o of state.orphans) {
      warn(o.key, `it has a translation of ${quote(o.of)} for a text it no longer writes (a list entry removed or a box emptied), so it is not written. Remove it in ${place}.`);
    }
    for (const { text, was } of state.changed) {
      warn(
        text.keys[0]!,
        text.box
          ? `its ${text.box} changed since you translated it (it read ${quote(was)}, now ${quote(text.of)}), so its translation may no longer fit. Check it in ${place}, then press “Keep the translation”.`
          : `the words 5CAM fills in for it changed since you translated them (they read ${quote(was)}, now ${quote(text.of)}): you changed a box they are made from, or a newer 5CAM words them differently. Check the translation in ${place}, then press “Keep the translation”.`
      );
    }
    for (const { translation, code } of state.unknown) {
      warn(translation.key, `its translation of ${quote(translation.of)} is in a language the game does not have (“${printable(code, 20)}”), so it is never shown. The game’s other languages are ${LANGUAGE_NAMES}. Remove it in ${place}.`);
    }
    for (const { text, variants } of state.divergent) {
      const ways = variants.map((x) => (x.translation ? variantWords(x.translation) : 'none, so the English shows')).join('; ');
      warn(
        text.keys[0]!,
        `${text.keys.length} of its texts have the same English, ${quote(text.of)}, but different translations (${ways}). Each is written as it is, but the section shows only the first. Choose one for all of them in ${place}, or type the translation again there.`
      );
    }
    for (const text of texts) {
      // Every role's own translation is checked: roles of one English may hold different ones.
      const said = new Set<string>();
      const once = (message: string) => {
        if (said.has(message)) return;
        said.add(message);
        warn(text.keys[0]!, message);
      };
      for (const { translation: t } of translationVariants(list, text.keys)) {
        if (!t) continue;
        for (const [code, words] of Object.entries(t.words)) {
          const language = gameLanguage(code);
          if (!language || words.trim() === '') continue;
          const written = shaped(words, text.shape, code);
          const english = quote(text.of);
          if (!samePlaceholders(text.written, written)) {
            const parts = [...new Set(textPlaceholders(text.written))].map((p) => `{${p}}`);
            once(
              `its ${language.name} words for ${english} do not keep the parts in braces the English has (${parts.length ? parts.join(', ') : 'none'}). The game fills in only those, so keep each one as it is (only words after a “:” inside the braces may change), and leave out any the English does not have.`
            );
          } else {
            const differ = markupDifferences(text.written, written);
            if (differ.length > 0) once(`check its ${language.name} words for ${english}: they differ from the English in ${differ.join(' and ')}. That may be meant; if not, copy them from the English.`);
          }
          // An advisor's advice has the same room in every language, and letters outside plain English take 2 to 4 bytes.
          if (isAdvice(text.keys)) {
            const bytes = new TextEncoder().encode(written).length;
            if (bytes > ADVICE_BYTES) {
              issues.push({ severity: 'error', componentId: c.id, field: `${TRANSLATIONS_FIELD}#${text.keys[0]!}`, message: `${quotedName(printable(c.name))}: its ${language.name} advice is too long, and the game crashes for a player in that language: it takes ${bytes} of the ${ADVICE_BYTES} places the game has (an accented letter takes two, some letters more). Shorten it in ${place}.` });
            }
          }
          const article = translatedArticleProblem(c, text, t, language);
          if (article) once(article);
          const problem = characterProblem(`${language.name} words for ${english}`, words, false);
          if (problem) once(problem);
        }
      }
    }
  }
}
