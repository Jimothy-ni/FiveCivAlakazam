/**
 * The texts an item writes as its "Other languages" section lists them and validation checks them: the generated mod's texts of the item (`writtenTexts`), one entry per English and use, named by the box whose
 * words they are (languages.ts `translatableTexts`). Browser-safe; no React.
 */

import type { GeneratedMod } from './generate';
import type { LinkedEdit, ModComponent } from './types';
import { isTweak, textOf } from './types';
import { translatableTexts, type TranslatableText, type WordBox } from './languages';
import { areaLayout, layoutWords, nameLabelOf, TRANSLATIONS_SLOT } from './schema/editorLayout';
import { tweakTargetInfo } from './schema/tweaks';
import { childTableSpec } from './schema/childTables';
import { listWords } from './schema/listWords';

/** The item's boxes of words, in the order its editor shows them: what names each text it writes. */
export function itemWordBoxes(c: ModComponent): WordBox[] {
  const words = layoutWords(c.area, isTweak(c) ? 'change' : 'new');
  const out: WordBox[] = [];
  if (!isTweak(c)) out.push({ key: 'name', label: nameLabelOf(c, words.name?.label ?? 'Name'), words: c.name, name: true, oneLine: true });
  // A change's new name is a name too (its area's name column).
  const nameColumn = isTweak(c) && c.area !== 'defines' ? tweakTargetInfo(c.area).textColumn : undefined;
  // A civilization's full name too: the game's sentences ask for its gender ("{@4: gender …}{4_CivName}", TXT_KEY_NOTIFICATION_CIV_RESURRECTED).
  const fullName = c.area === 'civilization' ? 'Description' : undefined;
  for (const [column, box] of words.texts) out.push({ key: box.key, label: box.label, words: textOf(c, column), name: column === nameColumn || column === fullName, oneLine: box.line });
  const ext = c.ext as { leader?: LinkedEdit; ability?: LinkedEdit } | undefined;
  for (const l of words.linked) out.push({ key: l.key, label: l.label, words: l.part === 'name' ? (ext?.[l.of]?.name ?? '') : (ext?.[l.of]?.texts[l.part.text] ?? ''), name: l.part === 'name', oneLine: l.part === 'name' || l.line });
  // A list's words (city names, a leader's lines), named by the list; a list of names one per line holds names.
  for (const [table, edit] of Object.entries(c.lists ?? {})) {
    const spec = childTableSpec(table);
    if (!spec || !edit) continue;
    const columns = spec.columns.filter((col) => col.kind === 'words').map((col) => col.column);
    for (const row of edit.added ?? []) for (const col of columns) if (typeof row[col] === 'string') out.push({ key: table, label: listWords(c, spec).label, words: row[col] as string, name: spec.present === 'names', list: true, oneLine: spec.present !== 'lines' });
  }
  return out.filter((b) => b.words.trim() !== '');
}

/**
 * The entries of an item's "Other languages" section, from the generated mod; undefined when its texts cannot all be
 * known (the mod could not be generated, or the item's own generator stopped), so no translation is taken for gone.
 */
export function itemTranslatables(c: ModComponent, generated: Pick<GeneratedMod, 'writtenTexts' | 'unwritten'> | undefined): TranslatableText[] | undefined {
  if (!generated?.writtenTexts || generated.unwritten?.includes(c.id)) return undefined;
  return translatableTexts(generated.writtenTexts.filter((t) => t.owner === c.id), itemWordBoxes(c));
}

/** Where an item's "Other languages" section is, in words: "the Other languages section at the end of the Text and art tab". */
export function translationsPlace(c: ModComponent): string {
  const tab = areaLayout(c.area, isTweak(c) ? 'change' : 'new')?.tabs.find((t) => t.slots.includes(TRANSLATIONS_SLOT));
  return tab ? `the Other languages section at the end of the ${tab.label} tab` : 'the Other languages section';
}
