/**
 * A name the game treats as a plural ("Candy Canes", "The Elves"): its English text row carries `Plurality` 2, which the
 * game's sentences read to choose "has" or "have", "is" or "are", "its" or "their" (docs/civ5-notes.md "Other
 * languages"). The game marks civilizations' short names, units, buildings and resources so, and only for those do its
 * sentences ask. Browser-safe; no React.
 */

import type { Area, ModComponent } from './types';
import { isTweak } from './types';
import { GAME_PLURAL_NAMES } from './schema/gamePluralNames.generated';

/** The key of its tick box, and the item field its value is stored in. */
export const PLURAL_NAME_FIELD = 'namePlural';

/** The kinds of new item whose name the game's sentences agree with. */
export const PLURAL_NAME_KINDS = ['civilization', 'unit', 'building', 'resource'] as const satisfies readonly Area[];

export const takesPluralName = (kind: string): boolean => (PLURAL_NAME_KINDS as readonly string[]).includes(kind);

/** Whether a new item's name is written as a plural. */
export function hasPluralName(c: ModComponent): boolean {
  return !isTweak(c) && takesPluralName(c.area) && c.namePlural === true;
}

/** Whether the game's own name of one of its rows is a plural ("Horses"), read from the installed game's text. */
export function gameNameIsPlural(table: string, column: string, type: string): boolean {
  return GAME_PLURAL_NAMES[`${table}.${column}`]?.includes(type) ?? false;
}
