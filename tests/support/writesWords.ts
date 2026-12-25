/** Whether a kind's or change area's items write words of their own: its editor has an "Other languages" section. */
import type { NewKind, TweakTarget } from '../../src/core/types';
import { areaLayout, TRANSLATIONS_SLOT } from '../../src/core/schema/editorLayout';

export function areaWritesWords(area: NewKind | TweakTarget, mode: 'new' | 'change'): boolean {
  return areaLayout(area, mode)?.tabs.some((t) => t.slots.includes(TRANSLATIONS_SLOT)) ?? false;
}
