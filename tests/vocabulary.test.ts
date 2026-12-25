/**
 * One vocabulary: no retired word of BANNED_VISIBLE (src/core/vocabulary.ts) in
 * any label, hint or intro the app shows.
 *
 * Scanned: every group label, intro, flag heading, label and hint of
 * TABLE_FIELDS (its groups and featured columns' words) and tableFields/changeOnly.ts
 * (the one word source, which a change's stat boxes read); the labels and hints of civ5data's
 * COMMON_DEFINES and defineWords.ts (RULE_WORDS, READER_NOTES), PERSONALITY_FIELDS, the approaches, LEADER_FLAVOR_GUIDANCE
 * and COMMON_LEADER_FLAVORS (the unique ability's columns are TABLE_FIELDS.Traits); the
 * starts' titles; and the string literals of label/hint/
 * allowEmpty/placeholder/summary/legend/addLabel/intro (as JSX attributes or
 * object keys) in src/renderer/src/. Whatever else is written in the source: tests/every-text.test.ts.
 *
 * Today's offenders are listed by file in tests/fixtures/vocabulary-allow.json.
 * An
 * entry whose text no longer offends fails the test, so the list only
 * shrinks. A text not on the list fails at once.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BANNED_VISIBLE, WORDS, bannedIn } from '../src/core/vocabulary';
import { TABLE_FIELDS } from '../src/core/schema/tableFields';
import { COMMON_LEADER_FLAVORS, LEADER_FLAVOR_GUIDANCE, MAJOR_CIV_APPROACHES, MINOR_CIV_APPROACHES, PERSONALITY_FIELDS } from '../src/core/schema/civ5data';
import { CHANGE_ONLY_WORDS } from '../src/core/schema/tableFields/changeOnly';
import { STARTS } from '../src/core/starts';
import { READER_NOTES, RULE_WORDS } from '../src/core/schema/defineWords';
import { allSettings } from '../src/core/settings';
import { allChildTableSpecs, childTableLabelByHand } from '../src/core/schema/childTables';
import { repoPath } from './support/repoPath';
import { PART } from './support/appTexts';

const ROOT = process.cwd();
const ALLOW = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/vocabulary-allow.json'), 'utf8')) as Record<string, string[]>;

/** The file each table's fields live in. */
const TABLE_FILE: Record<string, string> = {
  Units: 'units',
  Buildings: 'buildings',
  Technologies: 'technologies',
  Resources: 'resources',
  Improvements: 'improvements',
  Eras: 'eras',
  UnitPromotions: 'promotions',
  Policies: 'policies',
  Beliefs: 'beliefs',
  GameSpeeds: 'gameSpeeds',
  HandicapInfos: 'handicaps',
  Projects: 'projects',
  MinorCivilizations: 'cityStates',
  Traits: 'traits',
};

/** Every visible text the scan reaches, with the file it is written in. */
function visibleTexts(): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const add = (file: string, text: string | undefined) => {
    if (typeof text === 'string' && text.trim()) out.push({ file, text });
  };
  for (const [table, fields] of Object.entries(TABLE_FIELDS)) {
    const file = `src/core/schema/tableFields/${TABLE_FILE[table] ?? table}.ts`;
    for (const t of fields.tabs ?? []) add(file, t.label);
    for (const g of fields.groups) {
      add(file, g.label);
      add(file, g.intro);
      add(file, g.flagsHeading);
      for (const s of [...(g.numbers ?? []), ...(g.selects ?? []), ...(g.texts ?? []), ...(g.flags ?? [])]) {
        add(file, s.label);
        add(file, s.hint);
      }
    }
    // The words of its featured columns (a change shows them as boxes).
    const w = fields.words;
    for (const s of [...(w?.numbers ?? []), ...(w?.selects ?? []), ...(w?.texts ?? []), ...(w?.flags ?? [])]) {
      add(file, s.label);
      add(file, s.hint);
    }
  }
  // The words of the tables only a change edits.
  for (const w of Object.values(CHANGE_ONLY_WORDS)) {
    for (const s of [...(w.numbers ?? []), ...(w.selects ?? []), ...(w.texts ?? []), ...(w.flags ?? [])]) {
      add('src/core/schema/tableFields/changeOnly.ts', s.label);
      add('src/core/schema/tableFields/changeOnly.ts', s.hint);
    }
  }
  const civ5data = 'src/core/schema/civ5data.ts';
  const pairs: [string, string | undefined][] = [
    ...PERSONALITY_FIELDS.flatMap((m): [string, string | undefined][] => [[civ5data, m.label], [civ5data, m.hint]]),
    ...[...MAJOR_CIV_APPROACHES, ...MINOR_CIV_APPROACHES].flatMap((m): [string, string | undefined][] => [[civ5data, m.label], [civ5data, m.hint]]),
    [civ5data, LEADER_FLAVOR_GUIDANCE],
    ...COMMON_LEADER_FLAVORS.flatMap((f): [string, string | undefined][] => [[civ5data, f.label], [civ5data, f.hint]]),
    ...STARTS.map((r): [string, string | undefined] => ['src/core/starts.ts', r.title]),
    // The global rules' hand words and the notes on the rules the game never uses (every generated title and hint is
    // scanned by tests/rule-words.test.tsx).
    ...Object.values(RULE_WORDS).flatMap((w): [string, string | undefined][] => [['src/core/schema/defineWords.ts', w.title], ['src/core/schema/defineWords.ts', w.hint]]),
    ...Object.values(READER_NOTES).flatMap((n): [string, string | undefined][] => [['src/core/schema/defineWords.ts', n.note], ['src/core/schema/defineWords.ts', n.tag]]),
  ];
  for (const [file, text] of pairs) add(file, text);

  // Every setting's words, from the settings index, so a change area's own boxes, a list's words
  // and a column's label are scanned wherever they are written: the lists' labels, hints and column labels too.
  for (const set of allSettings()) {
    if (set.labelSource === 'machine') continue; // a name made from the table, the reach test's hLabel list
    add('src/core/settings.ts (every setting)', set.label);
    add('src/core/settings.ts (every setting)', set.hint);
  }
  for (const spec of allChildTableSpecs()) {
    if (!childTableLabelByHand(spec.table)) continue;
    add(`src/core/schema/childTables (${spec.table})`, spec.label);
    add(`src/core/schema/childTables (${spec.table})`, spec.hint);
    for (const c of spec.columns) add(`src/core/schema/childTables (${spec.table})`, c.label);
  }

  const NAMES = 'label|hint|allowEmpty|placeholder|summary|legend|addLabel|intro';
  const attr = new RegExp(`\\b(?:${NAMES})=(?:"([^"]*)"|\\{'((?:[^'\\\\]|\\\\.)*)'\\}|\\{"((?:[^"\\\\]|\\\\.)*)"\\}|\\{\`([^\`]*)\`\\})`, 'g');
  const key = new RegExp(`\\b(?:${NAMES})\\s*:\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)"|\`([^\`]*)\`)`, 'g');
  for (const path of walk(join(ROOT, 'src/renderer/src'))) {
    const file = repoPath(path);
    const src = readFileSync(path, 'utf8');
    for (const re of [attr, key]) {
      for (const m of src.matchAll(re)) add(file, (m.slice(1).find((g) => g !== undefined) ?? '').replace(/\\(.)/g, '$1').replace(/\$\{[^{}]*\}/g, PART));
    }
  }
  return out;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

const texts = visibleTexts();
const offenders = texts.filter((t) => bannedIn(t.text).length > 0);

describe('one vocabulary', () => {
  it('reaches the texts it means to scan', () => {
    const files = new Set(texts.map((t) => t.file));
    expect(texts.length).toBeGreaterThan(1500);
    for (const f of ['src/core/schema/tableFields/units.ts', 'src/core/schema/civ5data.ts', 'src/core/starts.ts', 'src/renderer/src/editors/hooks/unit.tsx', 'src/renderer/src/editors/shared/fieldEditors.tsx'])
      expect(files, f).toContain(f);
  });

  it('refuses a retired word in a label, hint or intro (unless the file is still on the allow-list)', () => {
    const bad = offenders
      .filter((o) => !(ALLOW[o.file] ?? []).includes(o.text))
      .map((o) => `${o.file}: "${o.text}" — ${bannedIn(o.text).map((b) => `use ${b.use}`).join('; ')}`);
    expect([...new Set(bad)]).toEqual([]);
  });

  it('the allow-list names only texts that still offend, so it only shrinks', () => {
    const now = new Set(offenders.map((o) => `${o.file}\u0000${o.text}`));
    const stale = Object.entries(ALLOW).flatMap(([file, list]) => list.filter((t) => !now.has(`${file}\u0000${t}`)).map((t) => `${file}: "${t}"`));
    expect(stale).toEqual([]);
  });

  it('the allow-list is empty', () => {
    expect(Object.entries(ALLOW).filter(([, list]) => list.length > 0)).toEqual([]);
  });

  it('the vocabulary itself passes its own rules', () => {
    for (const w of [WORDS.basedOn, WORDS.keep(), WORDS.keep(8), WORDS.keep('Iron Working'), WORDS.keepsFrom('Market'), WORDS.noBase, WORDS.ability, WORDS.game, WORDS.gameShort, WORDS.outOfDate, WORDS.aiWants])
      expect(bannedIn(w), w).toEqual([]);
    expect(WORDS.keep(8)).toBe('Keep (8)');
    expect(WORDS.keep()).toBe('Keep');
  });

  it('catches each retired form, and lets through what the rules allow', () => {
    const caught = (s: string) => bannedIn(s).length > 0;
    for (const s of [
      'Keep base value',
      'Keep the copied value',
      "Keep base unit's",
      'Blank keeps it.',
      'Game default',
      'Inherits the cloned row',
      'Obsoleted by technology',
      'Computer players’ build flavours',
      'How keen the AI is (Unit_Flavors).',
      'Combat & defence',
      'Text & icon',
      'More columns',
      'Base-game tweak',
      'the civ’s trait',
      'Defense bonus',
      'favors the coast',
      'No base unit uses it.',
      '0 at every base difficulty.',
      'its page in the encyclopedia',
      'a WorldBuilder map',
      'aims for a culture victory',
      'a starting position',
      'each Natural Wonder tile',
      'leans toward it',
      'Its effect is untested.',
      'the computer plays it',
      'Leave it blank.',
      '-1 = no limit.',
      "the game's own",
    ])
      expect(caught(s), s).toBe(true);
    for (const s of ['the unit it is based on', 'World wonder limit', 'Yields. Natural wonders', 'a computer player', '-1: no limit.', 'Start with no copied effects', 'Civ V', 'Keep (8)', 'How much computer players want it (Modders: Unit_Flavors)', 'TXT_KEY_UNIT_WARRIOR', 'City defence', 'Goes out of date with'])
      expect(caught(s), s).toBe(false);
    expect(BANNED_VISIBLE.every((b) => b.use.trim().length > 0)).toBe(true);
  });
});

it('one tag marks a box or rule that changes nothing', () => {
  expect(WORDS.noEffectTag).toBe('(no effect)');
  expect(bannedIn('Diplomatic voting (does nothing)').length).toBe(1);
  expect(bannedIn('Great Scientist science (%), not used').length).toBe(1);
  expect(bannedIn(`Diplomatic voting ${WORDS.noEffectTag}`)).toEqual([]);
});
