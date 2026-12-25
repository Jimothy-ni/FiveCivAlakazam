/**
 * What a change sets, in words, for the question asked before its area is changed ("Its 2 changes and own picture for
 * the unit Warrior are cleared…"). Each part is said without an article, so it reads after "Its"; each knows whether
 * it is one thing or several, for the verb. Browser-safe, no React (tests/change-icons-editor.test.tsx tries every mix).
 */

import type { TweakComponent } from '../../../../core/types';
import { textOf } from '../../../../core/types';
import { andList, quotedName } from '../../../../core/format';
import { changeText } from '../../../../core/schema/areas';
import { tweakTargetInfo } from '../../../../core/schema/tweaks';
import { listHoldsSomething } from '../shared/undoing';

interface ContentPart {
  words: string;
  plural: boolean;
}

/** What the change sets; empty when it sets nothing. */
export function tweakContents(t: TweakComponent): ContentPart[] {
  const parts: ContentPart[] = [];
  const rules = t.ext.gameplayRules?.length;
  if (rules) parts.push({ words: rules === 1 ? 'effect during play' : rules + ' effects during play', plural: rules !== 1 });
  const n = Object.keys(t.columns ?? {}).length;
  if (n) parts.push({ words: `${n} ${n === 1 ? 'change' : 'changes'}`, plural: n !== 1 });
  if (t.area === 'defines') return parts;
  const info = tweakTargetInfo(t.area);
  const rename = changeText(t, 'name');
  if (rename.trim()) parts.push({ words: `new name ${quotedName(rename)}`, plural: false });
  if (changeText(t, 'help').trim()) parts.push({ words: 'new description', plural: false });
  if (Object.keys(t.texts).some((column) => column !== info.textColumn && column !== info.helpColumn && textOf(t, column).trim())) parts.push({ words: 'new text', plural: false });
  if (t.area === 'promotion' && t.ext.noPrereqOr) parts.push({ words: 'emptied “Needs one of these first” list', plural: false });
  const rows = Object.values(t.lists ?? {}).filter(listHoldsSomething).length;
  if (rows) parts.push({ words: `changes to ${rows} ${rows === 1 ? 'list' : 'lists'}`, plural: true });
  const translated = t.translations?.length;
  if (translated) parts.push({ words: translated === 1 ? 'translation' : `${translated} translations`, plural: translated !== 1 });
  // Its own icons and pictures (a fit is not a picture).
  const images = Object.entries(t.assets ?? {}).filter(([place, id]) => !place.endsWith('.fit') && !!id).length;
  if (images) parts.push({ words: images === 1 ? 'own picture' : `${images} own pictures`, plural: images !== 1 });
  return parts;
}

/** The question's sentence: "Its … for the <area> <row> is (are) cleared, because it does (they do) not apply to the new area." */
export function clearedSentence(parts: readonly ContentPart[], where: string): string {
  const one = parts.length === 1 && !parts[0]!.plural;
  return `Its ${andList(parts.map((p) => p.words))} for ${where} ${one ? 'is' : 'are'} cleared, because ${one ? 'it does' : 'they do'} not apply to the new area.`.replace(/ {2,}/g, ' ');
}
