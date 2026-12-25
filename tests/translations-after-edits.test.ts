/**
 * Translations that must stay honest after edits: a review one language
 * clears never hides another's; texts that share their English but hold different translations are each checked and
 * said; a role stays the same through a rename to a word the key itself holds; the game checklist counts only the
 * translations the game is given.
 */

import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { gameTestsFor } from '../src/core/gameTests';
import { translatableTexts, translationState, withTranslation } from '../src/core/languages';
import type { ModComponent, ModProject, UnitComponent } from '../src/core/types';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Words', 'Test');
  p.components.push(...components);
  return p;
};
const translationIssues = (p: ModProject) => validateProject(p).filter((i) => i.field?.startsWith('translations'));
const roleOf = (p: ModProject, c: ModComponent, ending: RegExp) => generateMod(p).writtenTexts!.find((t) => t.owner === c.id && ending.test(t.tag))!.key!;

describe('a review stays open for every language translated from the old English', () => {
  const entry = [{ keys: ['K'], of: 'New', written: 'New', use: 'words' as const }];

  it('editing French after the English changed leaves German marked to review', () => {
    let list = withTranslation(undefined, ['K'], 'Old', 'de_DE', { words: 'Alt' });
    list = withTranslation(list, ['K'], 'New', 'fr_FR', { words: 'Nouveau' });
    expect(translationState(list, entry).changed).toEqual([{ text: entry[0], was: 'Old' }]);
  });

  it('clearing one language leaves the other language’s review open', () => {
    let list = withTranslation(undefined, ['K'], 'Old', 'de_DE', { words: 'Alt' });
    list = withTranslation(list, ['K'], 'Old', 'fr_FR', { words: 'Vieux' });
    list = withTranslation(list, ['K'], 'New', 'fr_FR', { words: '' });
    expect(translationState(list, entry).changed).toHaveLength(1);
  });

  it('a translation typed when no other language has words is of the English now', () => {
    let list = withTranslation(undefined, ['K'], 'Old', 'de_DE', { words: 'Alt' });
    list = withTranslation(list, ['K'], 'New', 'de_DE', { words: 'Neu' });
    expect(translationState(list, entry).changed).toEqual([]);
  });
});

describe('texts sharing their English but translated differently', () => {
  const scout = () => {
    const u = newUnit('Scouty');
    u.row = { ...u.row, new: 'UNIT_SCOUT' };
    u.texts = { Help: 'Test unit', Strategy: 'Test unit', Civilopedia: 'Test unit' };
    return u;
  };
  const keysOf = (p: ModProject, u: UnitComponent) => generateMod(p).writtenTexts!.filter((t) => t.owner === u.id && /_(HELP|STRATEGY)$/.test(t.tag)).map((t) => t.key!);

  it('checks every key’s words: a part in braces the English does not have is found on the second one', () => {
    const u = scout();
    const p = projectOf(u);
    const [help, strategy] = keysOf(p, u);
    u.translations = [
      { key: help!, of: 'Test unit', words: { fr_FR: 'Allez' } },
      { key: strategy!, of: 'Test unit', words: { fr_FR: 'Venez {1_Num}' } },
    ];
    const messages = translationIssues(p).map((i) => i.message);
    expect(messages.some((m) => /do not keep the parts in braces/.test(m) && /French/.test(m))).toBe(true);
  });

  it('says the translations differ, so the one box does not hide what is written', () => {
    const u = scout();
    const p = projectOf(u);
    const [help, strategy] = keysOf(p, u);
    u.translations = [
      { key: help!, of: 'Test unit', words: { fr_FR: 'Allez' } },
      { key: strategy!, of: 'Test unit', words: { fr_FR: 'Venez' } },
    ];
    const messages = translationIssues(p).map((i) => i.message);
    expect(messages.some((m) => /different translations/.test(m) && /Allez/.test(m) && /Venez/.test(m))).toBe(true);
    // One translated and one not is a difference too: the second is written in English.
    u.translations = [{ key: help!, of: 'Test unit', words: { fr_FR: 'Allez' } }];
    expect(translationIssues(p).some((i) => /different translations/.test(i.message))).toBe(true);
  });

  it('texts translated alike are one entry and say nothing', () => {
    const u = scout();
    const p = projectOf(u);
    const keys = generateMod(p).writtenTexts!.filter((t) => t.owner === u.id && t.text === 'Test unit').map((t) => t.key!);
    expect(keys).toHaveLength(3);
    u.translations = keys.map((key) => ({ key, of: 'Test unit', words: { fr_FR: 'Un test' } }));
    expect(translationIssues(p)).toEqual([]);
    const written = generateMod(p).writtenTexts!.filter((t) => t.owner === u.id);
    const state = translationState(u.translations, translatableTexts(written, [{ key: 'x', label: 'Help text', words: 'Test unit' }]));
    expect(state.divergent).toEqual([]);
  });
});

describe('a rename to a word its keys hold keeps each text’s role', () => {
  for (const prefix of ['EX', '']) {
    for (const name of ['Help', 'Unit', 'Strategy', 'Pedia']) {
      it(`a unit renamed ${name}${prefix ? ` with prefix ${prefix}` : ''} keeps the roles of a Ranger`, () => {
        const roles = (n: string) => {
          const u = newUnit(n);
          u.row = { ...u.row, new: 'UNIT_SCOUT' };
          u.texts = { Help: 'Please', Strategy: 'Plan', Civilopedia: 'Story' };
          const p = projectOf(u);
          p.properties.typePrefix = prefix;
          return generateMod(p)
            .writtenTexts!.filter((t) => t.owner === u.id && !t.derived)
            .map((t) => t.key)
            .sort();
        };
        expect(roles(name)).toEqual(roles('Ranger'));
      });
    }
  }

  it('a civilization named as its leader keeps the leader’s roles when it is renamed', () => {
    const civ = newCivilization('Bob');
    civ.ext.leader.name = 'Bob';
    const p = projectOf(civ);
    p.properties.typePrefix = 'EX';
    const roles = () => generateMod(p).writtenTexts!.filter((t) => t.owner === civ.id && !t.derived).map((t) => `${t.text}=${t.key}`).filter((x) => x.startsWith('Bob=') || /LEADER/.test(x));
    const leaderRoles = () => roles().filter((x) => /LEADER/.test(x)).map((x) => x.split('=')[1]);
    const before = leaderRoles();
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((k) => k!.includes('{LEADER}'))).toBe(true);
    civ.name = 'Al';
    expect(leaderRoles()).toEqual(before);
  });

  it('a translation of the help text survives the rename to Help', () => {
    const u = newUnit('Ranger');
    u.row = { ...u.row, new: 'UNIT_SCOUT' };
    u.texts = { Help: 'Please' };
    const p = projectOf(u);
    p.properties.typePrefix = 'EX';
    // Its help text is also its blank Strategy and Civilopedia texts: three roles, translated alike.
    const helpRoles = () => generateMod(p).writtenTexts!.filter((t) => t.owner === u.id && t.text === 'Please').map((t) => t.key!);
    const keys = helpRoles();
    expect(keys).toHaveLength(3);
    u.translations = keys.map((key) => ({ key, of: 'Please', words: { fr_FR: 'S’il vous plaît' } }));
    u.name = 'Help';
    expect(helpRoles()).toEqual(keys);
    expect(translationIssues(p)).toEqual([]);
  });
});

describe('the game checklist counts only translations the game is given', () => {
  const named = () => {
    const u = newUnit('Ranger');
    u.row = { ...u.row, new: 'UNIT_SCOUT' };
    const p = projectOf(u);
    return { u, p, name: roleOf(p, u, /UNIT_RANGER$/) };
  };
  const ids = (p: ModProject) => gameTestsFor(p).map((e) => e.id);

  it('a French name with a gender needs both tests (control)', () => {
    const { u, p, name } = named();
    u.translations = [{ key: name, of: 'Ranger', words: { fr_FR: 'Rôdeur' }, gender: { fr_FR: 'masculine' } }];
    expect(ids(p)).toEqual(expect.arrayContaining(['G511', 'G513']));
  });

  it('a gender left after its words were cleared is not written, so it needs neither', () => {
    const { u, p, name } = named();
    u.translations = [{ key: name, of: 'Ranger', words: {}, gender: { fr_FR: 'masculine' }, plural: { fr_FR: true } }];
    expect(ids(p)).not.toContain('G511');
    expect(ids(p)).not.toContain('G513');
  });

  it('a gender in a language that gives names none, or one the game lacks, is not written', () => {
    const { u, p, name } = named();
    u.translations = [{ key: name, of: 'Ranger', words: { ja_JP: 'レンジャー', xx_XX: 'Rangr' }, gender: { ja_JP: 'masculine', xx_XX: 'feminine' }, article: { xx_XX: 'vowel' } }];
    expect(ids(p)).toContain('G511');
    expect(ids(p)).not.toContain('G513');
    u.translations = [{ key: name, of: 'Ranger', words: { xx_XX: 'Rangr' } }];
    expect(ids(p)).not.toContain('G511');
  });

  it('a translation of a text the item no longer writes is not written', () => {
    const { u, p } = named();
    u.translations = [{ key: 'TXT_KEY_UNIT_{ITEM}_GONE', of: 'Gone', words: { fr_FR: 'Parti' }, gender: { fr_FR: 'feminine' } }];
    expect(ids(p)).not.toContain('G511');
    expect(ids(p)).not.toContain('G513');
  });
});
