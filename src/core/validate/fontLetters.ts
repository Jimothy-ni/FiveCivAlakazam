/**
 * Letters the game's own font does not have (../gameFont.ts): where one stands, players see a space. One warning an
 * item for its English words, on the first box with one, and one for each language drawn by that font. Marks with a
 * plain twin (curly quotation marks, dashes) are written plainly and not spoken of.
 */

import { quotedName } from '../format';
import { gameLanguage } from '../languages';
import { missingLetters, OWN_FONT_LANGUAGES, plainLetters } from '../gameFont';
import { itemWordBoxes } from '../translationTexts';
import type { ModComponent, ModProject, ValidationIssue } from '../types';
import { printable } from './characters';

const MOST = 3;

/** The first few words with a missing letter, those letters, and how many more words have one. */
function wordsOf(texts: readonly string[]): { words: string[]; letters: string[]; more: number } {
  const words = [...new Set(texts.flatMap((t) => t.split(/\s+/)).filter((w) => missingLetters(w).length > 0))];
  return { words: words.slice(0, MOST), letters: [...new Set(words.flatMap(missingLetters))], more: Math.max(0, words.length - MOST) };
}

function message(where: string, texts: readonly string[], languages: string): string | undefined {
  const { words, letters, more } = wordsOf(texts);
  if (words.length === 0) return undefined;
  const plain = words.map(plainLetters);
  const list = words.map((w) => `“${printable(w, 30)}”`).join(', ') + (more > 0 ? ` and ${more} more` : '');
  const one = letters.length === 1;
  const fix = plain.every((p) => p !== undefined && p !== '') ? `Write ${plain.map((p) => `“${p}”`).join(', ')}, or leave ${one ? 'it' : 'them'}.` : `Use other letters, or leave ${one ? 'it' : 'them'}.`;
  return `${where} ${words.length + more === 1 ? 'has' : 'have'} ${letters.slice(0, 8).map((l) => `“${l}”`).join(' ')}${letters.length > 8 ? ' and others' : ''} (${list}). The game’s own font has no such ${one ? 'letter' : 'letters'}, so players see a gap there ${languages}. ${fix}`;
}

export function validateFontLetters(project: ModProject, issues: ValidationIssue[]): void {
  const p = project.properties;
  for (const [field, label] of [['name', 'Mod name'], ['teaser', 'One-line summary'], ['description', 'Description'], ['authors', 'Your name (author)']] as const) {
    const said = typeof p[field] === 'string' ? message(`the box “${label}”`, [p[field]], 'on the game’s Mods screen') : undefined;
    if (said) issues.push({ severity: 'warning', componentId: null, field, message: `Mod properties: ${said}` });
  }
  for (const c of project.components) validateItem(c, issues);
}

function validateItem(c: ModComponent, issues: ValidationIssue[]): void {
  const name = `${quotedName(printable(c.name))}: `;
  const boxes = itemWordBoxes(c).filter((b) => missingLetters(b.words).length > 0);
  if (boxes.length > 0) {
    const labels = [...new Set(boxes.map((b) => `“${b.label}”`))];
    const said = message(`the ${labels.length === 1 ? 'box' : 'boxes'} ${labels.join(', ')}`, boxes.map((b) => b.words), 'in English, French, German, Spanish and Italian');
    if (said) issues.push({ severity: 'warning', componentId: c.id, field: boxes[0]!.key, message: name + said });
  }
  for (const code of OWN_FONT_LANGUAGES) {
    const language = gameLanguage(code);
    if (!language) continue;
    const texts = (c.translations ?? []).filter((t) => missingLetters(t.words[code] ?? '').length > 0);
    const said = texts.length > 0 ? message(`its ${language.name} words`, texts.map((t) => t.words[code]!), `in ${language.name}`) : undefined;
    if (said) issues.push({ severity: 'warning', componentId: c.id, field: `translations#${texts[0]!.key}`, message: name + said });
  }
}
