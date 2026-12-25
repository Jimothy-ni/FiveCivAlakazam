/**
 * Translations 0.5.0 saved under roles this version gives otherwise: a civilization
 * called as its leader, a unit called Help (with a prefix) and one called Unit. On loading, each translation is carried
 * to its text's role now, so the mod writes it, validation finds no orphan, and the next save keeps it there; an
 * ambiguous or taken role is left as it was. A project saved by this version keeps its translations through a rename.
 */

import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { normalizeTypePrefix, withNamesAsBefore } from '../src/core/ids';
import { withCarriedRoles, type WrittenText } from '../src/core/languages';
import { rolesBefore } from '../src/core/textRolesBefore';
import { isNew, type ModProject } from '../src/core/types';
import { reducer, type AppState } from '../src/renderer/src/state';
import { everyChangeAreaProject, everyKindProject } from './support/coverageProjects';
import { fr, french, projectOf, reopened, savedBy050, translationIssues } from './support/oldRoles';

describe('a 0.5.0 project whose translations had other roles', () => {
  it('a civilization called as its leader: the leader’s name, speech line and Civilopedia text are written and not orphaned', () => {
    const { p, changed } = reopened(savedBy050().civ);
    const rows = french(p);
    expect(rows.get('TXT_KEY_LEADER_BOB')).toBe('Bobu');
    expect(rows.get('TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_BOB_NAME')).toBe('Bobu');
    expect(rows.get('TXT_KEY_LEADER_BOB_RESPONSE__1')).toBe('Bonjour.');
    expect(rows.get('TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_BOB_TEXT_1')).toBe('Bob menait les Bob.');
    expect(rows.get('TXT_KEY_CIV5_5CAM_BOB_TEXT_1')).toBe('Bob menait les Bob.');
    expect(translationIssues(p)).toEqual([]);
    expect(changed).toEqual([expect.stringMatching(/^“Bob”: 4 translations were moved to the text they belong to/)]);
    // Saved again and reopened: kept where they now are, nothing more to move.
    const again = reopened(p);
    expect(again.changed).toEqual([]);
    expect(again.p.components[0]!.translations).toEqual(p.components[0]!.translations);
  });

  it('a unit called Help, with a prefix: its help text’s translation is written and not orphaned', () => {
    const { p, changed } = reopened(savedBy050().help);
    const rows = french(p);
    expect(rows.get('TXT_KEY_UNIT_EX_HELP')).toBe('Aide');
    expect(rows.get('TXT_KEY_UNIT_EX_HELP_HELP')).toBe('S\'il vous plaît');
    expect(rows.get('TXT_KEY_UNIT_EX_HELP_STRATEGY')).toBe('S\'il vous plaît');
    expect(translationIssues(p)).toEqual([]);
    expect(changed).toHaveLength(1);
    expect(p.components[0]!.translations!.map((t) => t.key)).not.toContain('TXT_KEY_UNIT_{ITEM}_{ITEM}');
  });

  it('a unit called Unit: its name and texts are written and not orphaned', () => {
    const { p } = reopened(savedBy050().unit);
    const rows = french(p);
    expect(rows.get('TXT_KEY_UNIT_UNIT')).toBe('Unité');
    expect(rows.get('TXT_KEY_UNIT_UNIT_HELP')).toBe('Je vous prie');
    expect(rows.get('TXT_KEY_UNIT_UNIT_PEDIA')).toBe('Je vous prie');
    expect(translationIssues(p)).toEqual([]);
  });
});

describe('carrying a translation to its role now, only when it is plain', () => {
  const w = (tag: string, key: string, text: string, legacyKey?: string): WrittenText => ({ tag, key, text, owner: 'x', ...(legacyKey ? { legacyKey } : {}) });

  it('moves one text’s translation from its old role', () => {
    const out = withCarriedRoles([fr('OLD', 'Hi', 'Salut')], [w('T', 'NEW', 'Hi', 'OLD')]);
    expect(out).toEqual({ list: [fr('NEW', 'Hi', 'Salut')], moved: 1 });
  });

  it('leaves it where the old role is still written, or the role now already has a translation', () => {
    const written = [w('T', 'NEW', 'Hi', 'OLD'), w('U', 'OLD', 'Other')];
    expect(withCarriedRoles([fr('OLD', 'Hi', 'Salut')], written).moved).toBe(0);
    const taken = [fr('OLD', 'Hi', 'Salut'), fr('NEW', 'Hi', 'Coucou')];
    expect(withCarriedRoles(taken, [w('T', 'NEW', 'Hi', 'OLD')])).toEqual({ list: taken, moved: 0 });
  });

  it('two texts of one old role: a copy to each whose English is the translation’s, else nothing', () => {
    const written = [w('T', 'A', 'Hi', 'OLD'), w('U', 'B', 'Bye', 'OLD')];
    expect(withCarriedRoles([fr('OLD', 'Hi', 'Salut')], written).list).toEqual([fr('A', 'Hi', 'Salut')]);
    expect(withCarriedRoles([fr('OLD', 'Gone', 'Parti')], written)).toEqual({ list: [fr('OLD', 'Gone', 'Parti')], moved: 0 });
  });
});

describe('a project saved by this version', () => {
  it('keeps its translations through a rename, with nothing carried on loading', () => {
    const civ = newCivilization('Bob');
    civ.ext.leader.name = 'Bob';
    const help = newUnit('Help');
    help.row = { ...help.row, new: 'UNIT_SCOUT' };
    help.texts = { Help: 'Please' };
    const p = projectOf('EX', civ, help);
    const written = generateMod(p).writtenTexts!;
    civ.translations = written.filter((t) => t.owner === civ.id && t.text === 'Bob' && !t.derived).map((t) => fr(t.key!, 'Bob', 'Bobu'));
    help.translations = written.filter((t) => t.owner === help.id && t.text === 'Please').map((t) => fr(t.key!, 'Please', 'S’il vous plaît'));
    const { p: loaded, changed } = reopened(p);
    expect(changed).toEqual([]);
    expect(loaded.components.map((c) => c.translations)).toEqual([civ.translations, help.translations]);
    // Renamed afterwards (the leader keeps its name): every translation still has its text (none is orphaned; the
    // civilization's own short name changed its English, which is a review, not a loss).
    loaded.components[0]!.name = 'Al';
    loaded.components[1]!.name = 'Ranger';
    expect(translationIssues(loaded).filter((i) => /no longer writes/.test(i.message))).toEqual([]);
    const rows = french(loaded);
    expect(rows.get('TXT_KEY_LEADER_EX_BOB')).toBe('Bobu');
    expect(rows.get('TXT_KEY_UNIT_EX_RANGER_HELP')).toBe('S\'il vous plaît');
    expect(reopened(loaded).changed).toEqual([]);
  });
});

describe('translations and names', () => {
  /** Names that read like parts of a text key, or do not fit in one. */
  const NAMES = ['1', 'Рыцарь 1', 'Text', 'Øst Help', 'Name', 'Воин (Warrior)', '5CAM', 'Unit', 'Desc', 'Short', '山川 Line', 'Heading'];
  const named = (p: ModProject, typePrefix: string, turn: number): ModProject => {
    p.properties.typePrefix = typePrefix;
    delete p.properties.frozenTypePrefix;
    const name = (i: number) => `${NAMES[(i + turn) % NAMES.length]!}${i >= NAMES.length ? ` x${i}` : ''}`;
    p.components.forEach((c, i) => {
      delete c.dbName;
      c.name = name(i);
      if (isNew(c, 'civilization')) c.ext = { ...c.ext, leader: { ...c.ext.leader, name: name(i + 3), dbName: '' }, ability: { ...c.ext.ability, name: turn % 2 ? name(i + 5) : '', dbName: '' } };
    });
    return p;
  };
  const texts = (p: ModProject, id: string) => generateMod(p).writtenTexts!.filter((w) => w.owner === id && !w.derived);
  /** Each text of the mod that has another's translation, or none. */
  const astray = (p: ModProject) => p.components.flatMap((c) => texts(p, c.id).filter((w) => c.translations?.find((t) => t.key === w.key)?.of !== w.text).map((w) => `${c.name}: ${w.tag}`));

  for (const [title, make] of [['new item', everyKindProject], ['change', everyChangeAreaProject]] as const) {
    it.each(['', 'MM', 'Ørn', 'TEXT'])(`every kind of ${title} saved by 0.6.1 with the prefix “%s” keeps each text’s translation`, (prefix) => {
      for (let turn = 0; turn < 4; turn++) {
        const p = named(make(), prefix, turn);
        withNamesAsBefore(() => {
          const all = generateMod(p).writtenTexts!;
          for (const c of p.components) {
            const own = all.filter((w) => w.owner === c.id);
            const roles = rolesBefore(c, normalizeTypePrefix(prefix), own.map((w) => w.tag));
            c.translations = own.flatMap((w, i) => (w.derived ? [] : [fr(roles[i]!.saved061, w.text, 'Mots')]));
          }
        });
        const { p: opened, changed } = reopened({ ...p, formatVersion: 15 });
        expect(astray(opened)).toEqual([]);
        expect(changed).toEqual([]);
      }
    });

    it(`every kind of ${title} gives its texts the same roles whatever it is called`, () => {
      const roles = (turn: number, prefix: string) => {
        const p = named(make(), prefix, turn);
        return p.components.map((c) => texts(p, c.id).map((w) => w.key));
      };
      const first = roles(0, '');
      for (let turn = 1; turn < NAMES.length; turn += 2) expect(roles(turn, turn % 4 === 1 ? 'TEXT' : 'Ørn')).toEqual(first);
    });
  }

  it('a change renamed in the window keeps its translations', () => {
    const boots = newTweak('unit');
    boots.row = { existing: 'UNIT_WARRIOR' };
    boots.name = 'Boots';
    boots.texts = { Help: 'Strong.' };
    boots.translations = [fr('TXT_KEY_UNIT_WARRIOR_{ITEM}_5CAM_HELP', 'Strong.', 'Fort.')];
    const p = { ...newProject('M', 'x', { typePrefix: 'MM' }), components: [boots] };
    const opened = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/p', project: p });
    const { project } = reducer(opened, { type: 'updateComponent', id: boots.id, patch: { name: 'Воин 1' } });
    expect([...french(project!).values()]).toEqual(['Fort.']);
    expect(translationIssues(project!)).toEqual([]);
  });
});
