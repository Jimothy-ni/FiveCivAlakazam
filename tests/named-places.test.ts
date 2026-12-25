/**
 * A hint that sends the reader somewhere names a place that is there: the tab is a tab of that editor, the box it puts
 * on a tab is drawn on it, and a box, list or switch named in quotation marks has exactly that name.
 */
import { describe, expect, it } from 'vitest';
import { allTexts, isSeen } from './support/appTexts';
import { hintOfChange } from '../src/core/hintParts';
import { COMPONENT_DEFS } from '../src/core/registry';
import { allChildTableSpecs, childTableSpec } from '../src/core/schema/childTables';
import { areaLayout, slotFields, walkSlots } from '../src/core/schema/editorLayout';
import { fieldLabel } from '../src/core/schema/fieldLabels';
import { listFieldsOn } from '../src/core/schema/listPlacement';
import { BROWSE_RULES } from '../src/core/schema/ruleTopics';
import { TABLE_FIELDS, columnGroupColumns, columnWords } from '../src/core/schema/tableFields';
import { TWEAK_TARGETS, tweakExtraGroups, tweakOwnTabLabel, tweakTargetInfo } from '../src/core/schema/tweaks';

const plain = (s: string) => s.toLowerCase().replace(/ \([^)]*\)$/g, '').replace(/[.…:?]+$/, '').trim();
interface Box { tab: string; label: string; hint: string }

/** Every box, list and fold of an editor with the tab it is on, and its tabs. */
function editorOf(area: string, mode: 'new' | 'change'): { tabs: Set<string>; boxes: Box[]; folds: Set<string> } | undefined {
  const layout = areaLayout(area as never, mode);
  if (!layout) return undefined;
  const table = layout.table ?? (mode === 'change' ? tweakTargetInfo(area as never).table : '');
  const goals = TABLE_FIELDS[table];
  const extra = mode === 'change' && area !== 'defines' ? tweakExtraGroups(area as never) : [];
  const labelOf = (id: string | undefined) => goals?.tabs?.find((t) => t.id === id)?.label ?? (mode === 'change' && id ? tweakOwnTabLabel(id) : 'More settings');
  const boxes: Box[] = [];
  const put = (tab: string, field: string) => {
    for (const w of [columnWords(table, field)?.spec, fieldLabel(area as never, field), mode === 'change' ? fieldLabel('tweak', field) : undefined, childTableSpec(field)]) if (w) boxes.push({ tab, label: w.label, hint: w.hint ?? '' });
  };
  for (const t of layout.tabs) for (const f of new Set([...slotFields(layout, t.slots), ...listFieldsOn(area, mode, t.id)])) put(t.label, f);
  const groups = [...(goals?.groups ?? []), ...extra];
  for (const g of groups) for (const c of columnGroupColumns([g])) put(labelOf(g.tab), c);
  const folds = new Set([...groups.map((g) => g.label), ...layout.tabs.flatMap((t) => walkSlots(t.slots).flatMap((s) => (s.t === 'fold' ? [s.title] : s.t === 'heading' ? [s.text] : [])))]);
  return { tabs: new Set([...layout.tabs.map((t) => t.label), ...groups.map((g) => labelOf(g.tab))]), boxes, folds };
}
const EDITORS = [
  ...Object.keys(COMPONENT_DEFS).filter((k) => k !== 'tweak').map((k) => [k, 'new'] as const),
  ...TWEAK_TARGETS.map((t) => [t.target, 'change'] as const),
].flatMap(([area, mode]) => { const e = editorOf(area, mode); return e ? [{ name: `${mode} ${area}`, ...e }] : []; });
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TABS = [...new Set(EDITORS.flatMap((e) => [...e.tabs]))].filter((t) => /^\p{Lu}/u.test(t)).sort((a, b) => b.length - a.length).map(escape).join('|');

/** What is wrong with the places a hint of this editor names. */
function wrongPlaces(hint: string, e: (typeof EDITORS)[number]): string[] {
  const out: string[] = [];
  for (const m of hint.matchAll(new RegExp(`(?:\\b(?:on|under|top of) (?:the |its )?|(?<=” )\\()“?(${TABS})”?(?: tab)?(?=[\\s,.;:)])`, 'g')))
    if (!e.tabs.has(m[1]!) && !e.folds.has(m[1]!)) out.push(`no tab ${m[1]}`);
  for (const m of hint.matchAll(new RegExp(`“([^“”]+)”(?:,? (?:on|under) (?:the |its )?| \\()“?(${TABS})\\b`, 'g'))) {
    if (e.tabs.has(m[2]!) && !e.boxes.some((b) => b.tab === m[2] && plain(b.label) === plain(m[1]!))) out.push(`“${m[1]}” is not on ${m[2]}`);
  }
  return out;
}

describe('a tab a hint names', () => {
  it('is a tab of that editor, and holds the box the hint puts on it', () => {
    const bad = EDITORS.flatMap((e) => e.boxes.flatMap((b) => wrongPlaces(b.hint, e).map((w) => `${e.name}, ${b.label}: ${w}`)));
    expect([...new Set(bad)]).toEqual([]);
  });
  it('would be found out', () => {
    const strategy = EDITORS.find((e) => e.name === 'change economicStrategy')!;
    expect(strategy.tabs).toContain('When it is on');
    expect(wrongPlaces('The number is on Starting place.', strategy)).toEqual(['no tab Starting place']);
    expect(wrongPlaces('Set “Trigger number” on What it gives.', EDITORS.find((e) => e.name === 'change belief')!)).toHaveLength(1);
  });
  it('is where the note about a strategy’s test stands', () => {
    for (const area of ['economicStrategy', 'militaryStrategy', 'cityStrategy'] as const) {
      expect(tweakOwnTabLabel(tweakTargetInfo(area).noteTab!)).toBe('When it is on');
      const says = EDITORS.find((e) => e.name === `change ${area}`)!.boxes.filter((b) => /the note at the top of/.test(b.hint));
      expect(says.length, area).toBeGreaterThan(0);
      for (const b of says) expect(b.hint, `${area} ${b.label}`).toContain('the note at the top of “When it is on”');
    }
  });
});

describe('a box named in quotation marks', () => {
  /** Every name something on the screen has: labels, titles, buttons, tabs. A text with a part put in stands for all of its kind. */
  const names = new Set<string>();
  const add = (s: unknown) => { if (typeof s === 'string') for (const x of [s, s.replace(/ \([^)]*\)/g, '')]) names.add(plain(x)); };
  const collect = (v: unknown, depth = 0): void => {
    if (depth > 7 || !v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (['label', 'title', 'summary', 'add', 'noneLabel', 'name'].includes(k)) add(x);
      collect(x, depth + 1);
    }
  };
  for (const v of [TABLE_FIELDS, allChildTableSpecs(), BROWSE_RULES, TWEAK_TARGETS]) collect(v);
  const texts = allTexts();
  for (const t of texts) if (!/[“”]/.test(t.text) && t.text.length < 90) add(t.text.replace(/ ?◦$/, ''));
  /** The words that send someone to a box, before its name. */
  const SENT = /(?:\b(?:under|on top of|turn on|switch on|switch off|turn off|clear|raise|lower|see|press|open|set|needs|without|needs the box)|\b(?:is|are) in) “([^“”◦]{2,90})”/gi;
  /** What a text quotes there that is no box of 5CAM's, each with why. */
  const NOT_A_BOX: Record<string, string> = {
    'City-state gift score': 'how the names of several rules begin',
    '._': 'the start of a leftover file’s name',
  };
  const unknown = (text: string) => [...text.matchAll(SENT)].map((m) => m[1]!).filter((q) => !names.has(plain(q)) && !(q in NOT_A_BOX));
  it('has that name', () => {
    const bad = texts.filter(isSeen).flatMap((t) => unknown(t.text).map((q) => `${t.file}:${t.line} “${q}”`));
    expect(bad).toEqual([]);
  });
  it('would be found out', () => {
    expect(unknown('For units, on top of “Unit and Building cost”.')).toEqual(['Unit and Building cost']);
    expect(unknown('For units, on top of “Unit cost”.')).toEqual([]);
  });
});

describe('what an empty box keeps', () => {
  it('is said once in every hint, and on a change it is the game’s', () => {
    for (const e of EDITORS) for (const b of e.boxes) expect((b.hint.match(/\bEmpty: /g) ?? []).length, `${e.name} ${b.label}`).toBeLessThan(2);
    expect(hintOfChange('Which works to put together. Empty: as the building it is based on.\nIt stands in the tooltip.')).toBe('Which works to put together. Empty: the game’s.\nIt stands in the tooltip.');
    const theming = walkSlots(areaLayout('building', 'change')!.tabs.flatMap((t) => t.slots)).find((s) => s.t === 'text' && s.column === 'ThemingBonusHelp') as { hint: string };
    expect(theming.hint.match(/Empty:/g)).toHaveLength(1);
  });
});
