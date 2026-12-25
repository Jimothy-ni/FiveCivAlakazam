/**
 * The words a list goes by on the screen: its label is the editor's own for it (fieldLabels, by the
 * kind of item, or a change's area's kind), else its spec's; its hint is its spec's. The one source for
 * the list field's name and hint and for every problem validation reports about the list, for the search for a setting
 * and for "What this mod does", so all name the list as the screen does. A presentation only a new item has (`presentNewOnly`: a new civilization's box of names, one per line) has words of its own that a
 * change, which shows the list as rows, does not use. Browser-safe.
 */

import type { ModComponent, NewKind, TweakTarget } from '../types';
import type { ChildTableSpec } from './childTables';
import { fieldLabel } from './fieldLabels';
import { AREA_KIND } from './tweaks';
import { isTweak } from '../types';

/** A list's label and hint, as the screen shows them on this item. */
export function listWords(component: ModComponent, spec: ChildTableSpec): { label: string; hint?: string | undefined } {
  return isTweak(component) ? listWordsOf({ change: component.area }, spec) : listWordsOf({ kind: component.area }, spec);
}

/** The same for any new item of a kind, or any change of an area (its area's kind has the words). */
export function listWordsOf(of: { kind: NewKind } | { change: TweakTarget }, spec: ChildTableSpec): { label: string; hint?: string | undefined } {
  const kind = 'kind' in of ? of.kind : AREA_KIND[of.change];
  const own = spec.presentNewOnly && 'change' in of ? undefined : kind && fieldLabel(kind, spec.table);
  // The hint is the spec's alone, so a corrected one is the one shown; only a box drawn another way has its own.
  return { label: own?.label ?? spec.label, hint: (spec.presentNewOnly && own?.hint) || spec.hint };
}
