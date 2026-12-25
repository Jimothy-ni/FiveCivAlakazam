/**
 * A change's new name and description by its area's columns (the area spec's texts, `changeTextColumn`), for tests
 * that build changes by hand. The editor writes them through its text boxes (the shell's text slots,
 * by column), so the app needs no writer of its own.
 */

import type { Texts, TweakTarget } from '../../src/core/types';
import { withText } from '../../src/core/types';
import { changeTextColumn } from '../../src/core/schema/areas';

/** A change's texts with its new name set (its area's name column); '' takes it out. */
export function withChangeName(t: { area: TweakTarget; texts: Texts }, words: string): Texts {
  const column = changeTextColumn(t.area, 'name');
  return column ? withText(t.texts, column, words) : t.texts;
}

/** A change's texts with its new description set (its area's help column); '' takes it out. */
export function withChangeHelp(t: { area: TweakTarget; texts: Texts }, words: string): Texts {
  const column = changeTextColumn(t.area, 'help');
  return column ? withText(t.texts, column, words) : t.texts;
}
